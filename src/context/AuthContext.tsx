import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  makeInviteId,
  makeSafeId,
  stripUndefined,
} from '../lib/firebase';
import { BusinessProfile, ShopCategory, ShopMember, UserRole } from '../types/erp';
import { INDIAN_STATES } from '../utils/gst';

export const SESSION_TIMEOUT_SECONDS = 300; // 5 minutes

export interface RegisterShopInput {
  companyName: string;
  shopCategory: ShopCategory | string;
  ownerName: string;
  gstin: string;
  stateCode: string;
  phone: string;
  address: string;
  upiId: string;
}

export interface UserShopSummary {
  id: string;
  companyName: string;
  shopCategory?: string;
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  activeShopId: string | null;
  member: ShopMember | null;
  role: UserRole | null;
  isAdmin: boolean;
  needsRegistration: boolean;
  existingShopCount: number;
  userShops: UserShopSummary[];
  sessionTimedOut: boolean;
  secondsRemaining: number;
  authBusy: boolean;
  authError: string;
  clearAuthError: () => void;
  extendSession: () => void;
  loginWithGoogle: () => Promise<void>;
  registerShop: (input: RegisterShopInput, forceAdditional?: boolean) => Promise<void>;
  switchShop: (shopId: string) => Promise<void>;
  openExistingShop: () => Promise<void>;
  logout: (timedOut?: boolean) => Promise<void>;
  refreshMembership: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function resolveUserEmail(fbUser: User): string {
  return (fbUser.email || fbUser.providerData?.[0]?.email || '').trim().toLowerCase();
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeShopId, setActiveShopId] = useState<string | null>(null);
  const [member, setMember] = useState<ShopMember | null>(null);
  const [needsRegistration, setNeedsRegistration] = useState(false);
  const [existingShopCount, setExistingShopCount] = useState(0);
  const [userShops, setUserShops] = useState<UserShopSummary[]>([]);
  const [sessionTimedOut, setSessionTimedOut] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(SESSION_TIMEOUT_SECONDS);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const lastActivityRef = useRef<number>(Date.now());
  const resolvingRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const popupLockRef = useRef<Promise<User | null> | null>(null);

  const clearAuthError = () => setAuthError('');

  const extendSession = useCallback(() => {
    lastActivityRef.current = Date.now();
    setSecondsRemaining(SESSION_TIMEOUT_SECONDS);
  }, []);

  const logout = useCallback(async (timedOut = false) => {
    setActiveShopId(null);
    setMember(null);
    setNeedsRegistration(false);
    setExistingShopCount(0);
    setUserShops([]);
    setSessionTimedOut(timedOut);
    setSecondsRemaining(SESSION_TIMEOUT_SECONDS);
    try {
      await signOut(auth);
    } catch {
      // ignore signOut failure
    }
  }, []);

  const loadUserShopsList = useCallback(async (shopIds: string[]) => {
    const uniqueIds = Array.from(new Set(shopIds.filter(Boolean))).slice(0, 20);
    if (uniqueIds.length === 0) {
      setUserShops([]);
      return;
    }
    const results = await Promise.all(
      uniqueIds.map(async (id) => {
        try {
          const snap = await getDoc(doc(db, 'shops', id));
          if (snap.exists()) {
            const d = snap.data() as BusinessProfile;
            return {
              id,
              companyName: d.companyName || id,
              shopCategory: d.shopCategory,
            } as UserShopSummary;
          }
        } catch {
          // User might not be an active member of this shop anymore
        }
        return null;
      })
    );
    setUserShops(results.filter((x): x is UserShopSummary => x !== null));
  }, []);

  const resolveUserShopInternal = useCallback(
    async (fbUser: User) => {
      const emailLower = resolveUserEmail(fbUser);

      // Extract verified email claim from ID token so shopInvites list rule matches server-side
      let claimEmail = '';
      try {
        const tokenRes = await fbUser.getIdTokenResult();
        const rawClaimEmail =
          (typeof tokenRes.claims.email === 'string' && tokenRes.claims.email) ||
          (
            tokenRes.claims as {
              firebase?: { identities?: { email?: string[] } };
            }
          )?.firebase?.identities?.email?.[0] ||
          '';
        claimEmail = rawClaimEmail.trim().toLowerCase();
      } catch {
        claimEmail = '';
      }

      // 1. Check pending staff invites for this user's token claim email
      if (claimEmail) {
        try {
          const invitesSnap = await getDocs(
            query(collection(db, 'shopInvites'), where('email', '==', claimEmail))
          );
          if (!invitesSnap.empty) {
            const inviteDoc = invitesSnap.docs[0];
            const inv = inviteDoc.data() as {
              id: string;
              shopId: string;
              shopName: string;
              email: string;
              displayName: string;
              role: UserRole;
              invitedByUid: string;
            };

            const memberRef = doc(db, 'shops', inv.shopId, 'members', fbUser.uid);
            const profileRef = doc(db, 'userProfiles', fbUser.uid);
            const [existingMemSnap, existingProfSnap] = await Promise.all([
              getDoc(memberRef).catch(() => null),
              getDoc(profileRef).catch(() => null),
            ]);

            const effectiveEmail = (claimEmail || emailLower).slice(0, 200);
            const resolvedName = (
              fbUser.displayName ||
              inv.displayName ||
              effectiveEmail ||
              'Staff Member'
            ).slice(0, 120);

            const prevData = existingProfSnap?.exists()
              ? (existingProfSnap.data() as { activeShopId?: string; shopIds?: string[] })
              : {};
            const mergedShopIds = Array.from(
              new Set([
                ...(prevData.shopIds || []),
                ...(prevData.activeShopId ? [prevData.activeShopId] : []),
                inv.shopId,
              ])
            ).slice(0, 20);

            const batch = writeBatch(db);
            if (existingMemSnap?.exists()) {
              batch.update(memberRef, {
                role: inv.role,
                status: 'active',
                displayName: resolvedName,
                addedByUid: inv.invitedByUid,
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(memberRef, {
                uid: fbUser.uid,
                email: effectiveEmail,
                displayName: resolvedName,
                role: inv.role,
                status: 'active',
                addedByUid: inv.invitedByUid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }

            batch.set(profileRef, {
              uid: fbUser.uid,
              email: effectiveEmail,
              displayName: resolvedName,
              activeShopId: inv.shopId,
              shopIds: mergedShopIds,
              updatedAt: serverTimestamp(),
            });
            await batch.commit();

            const logId = makeSafeId('log');
            await setDoc(doc(db, 'shops', inv.shopId, 'auditLogs', logId), {
              id: logId,
              shopId: inv.shopId,
              actorUid: fbUser.uid,
              actorName: resolvedName,
              actorEmail: effectiveEmail,
              actorRole: inv.role,
              action: 'AUTH',
              entityType: 'MEMBER',
              entityId: fbUser.uid,
              entityName: resolvedName,
              summary: `Accepted ${inv.role} invite and joined ${inv.shopName}`,
              createdAt: serverTimestamp(),
            });
            await deleteDoc(doc(db, 'shopInvites', inviteDoc.id));
          }
        } catch (err) {
          console.error('Error checking invites:', err);
        }
      }

      // 2. Load userProfiles/{uid}
      const profilePath = `userProfiles/${fbUser.uid}`;
      let profileSnap;
      try {
        profileSnap = await getDoc(doc(db, 'userProfiles', fbUser.uid));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, profilePath);
      }

      if (!profileSnap.exists()) {
        setActiveShopId(null);
        setMember(null);
        setExistingShopCount(0);
        setUserShops([]);
        setNeedsRegistration(true);
        return;
      }

      const profileData = profileSnap.data() as { activeShopId?: string; shopIds?: string[] };
      const allShopIds = Array.from(
        new Set([
          ...(profileData.shopIds || []),
          ...(profileData.activeShopId ? [profileData.activeShopId] : []),
        ])
      );
      setExistingShopCount(allShopIds.length);
      void loadUserShopsList(allShopIds);

      const shopId = profileData.activeShopId || allShopIds[0];
      if (!shopId) {
        setActiveShopId(null);
        setMember(null);
        setNeedsRegistration(true);
        return;
      }

      // 3. Load shops/{shopId}/members/{uid}
      const memberPath = `shops/${shopId}/members/${fbUser.uid}`;
      let memSnap;
      try {
        memSnap = await getDoc(doc(db, 'shops', shopId, 'members', fbUser.uid));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, memberPath);
      }

      if (!memSnap.exists()) {
        setActiveShopId(null);
        setMember(null);
        setNeedsRegistration(true);
        return;
      }

      const memData = memSnap.data() as ShopMember;
      if (memData.status === 'disabled') {
        setAuthError('Your account access for this shop has been disabled by the Shop Admin.');
        await signOut(auth);
        setActiveShopId(null);
        setMember(null);
        return;
      }

      lastActivityRef.current = Date.now();
      setSecondsRemaining(SESSION_TIMEOUT_SECONDS);
      setActiveShopId(shopId);
      setMember(memData);
      setNeedsRegistration(false);
      setSessionTimedOut(false);
    },
    [loadUserShopsList]
  );

  // Deduplicate concurrent resolveUserShop calls for the same UID
  const resolveUserShop = useCallback(
    async (fbUser: User) => {
      if (resolvingRef.current && resolvingRef.current.uid === fbUser.uid) {
        return resolvingRef.current.promise;
      }
      const promise = resolveUserShopInternal(fbUser).finally(() => {
        if (resolvingRef.current?.promise === promise) {
          resolvingRef.current = null;
        }
      });
      resolvingRef.current = { uid: fbUser.uid, promise };
      return promise;
    },
    [resolveUserShopInternal]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      if (!fbUser) {
        setActiveShopId(null);
        setMember(null);
        setNeedsRegistration(false);
        setExistingShopCount(0);
        setUserShops([]);
        setAuthReady(true);
        return;
      }
      try {
        await resolveUserShop(fbUser);
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to load your shop session.'
        );
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [resolveUserShop]);

  // 5-Minute Inactivity Session Timeout Monitor
  useEffect(() => {
    if (!user || !activeShopId || !member) return;

    const bumpActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'keydown',
      'mousedown',
      'touchstart',
      'scroll',
    ];
    events.forEach((ev) => window.addEventListener(ev, bumpActivity, { passive: true }));

    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - lastActivityRef.current) / 1000);
      const rem = Math.max(0, SESSION_TIMEOUT_SECONDS - elapsed);
      setSecondsRemaining(rem);
      if (rem <= 0) {
        window.clearInterval(timer);
        logout(true);
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
      events.forEach((ev) => window.removeEventListener(ev, bumpActivity));
    };
  }, [user, activeShopId, member, logout]);

  const signInWithGooglePopup = async (): Promise<User | null> => {
    if (popupLockRef.current) {
      return popupLockRef.current;
    }
    const run = (async () => {
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        return cred.user;
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        const msg = err instanceof Error ? err.message : '';
        if (code === 'auth/popup-blocked') {
          throw new Error(
            'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.'
          );
        }
        if (
          code === 'auth/popup-closed-by-user' ||
          code === 'auth/cancelled-popup-request' ||
          msg.includes('Pending promise was never set')
        ) {
          return null;
        }
        throw err;
      } finally {
        popupLockRef.current = null;
      }
    })();
    popupLockRef.current = run;
    return run;
  };

  const loginWithGoogle = async () => {
    setAuthBusy(true);
    setAuthError('');
    setSessionTimedOut(false);
    try {
      const fbUser = await signInWithGooglePopup();
      if (fbUser) {
        await resolveUserShop(fbUser);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const openExistingShop = async () => {
    if (!auth.currentUser) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      await resolveUserShop(auth.currentUser);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to open existing shop.');
    } finally {
      setAuthBusy(false);
    }
  };

  const switchShop = async (shopId: string) => {
    if (!auth.currentUser || !shopId) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      const fbUser = auth.currentUser;
      const emailLower = resolveUserEmail(fbUser);
      const profileRef = doc(db, 'userProfiles', fbUser.uid);
      const profSnap = await getDoc(profileRef);
      const prevData = profSnap.exists()
        ? (profSnap.data() as { shopIds?: string[]; displayName?: string })
        : {};
      const mergedShopIds = Array.from(new Set([...(prevData.shopIds || []), shopId])).slice(0, 20);

      await setDoc(profileRef, {
        uid: fbUser.uid,
        email: emailLower,
        displayName: (
          prevData.displayName ||
          fbUser.displayName ||
          emailLower ||
          'Shop User'
        ).slice(0, 120),
        activeShopId: shopId,
        shopIds: mergedShopIds,
        updatedAt: serverTimestamp(),
      });
      await resolveUserShop(fbUser);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to switch shop.');
    } finally {
      setAuthBusy(false);
    }
  };

  const registerShop = async (input: RegisterShopInput, forceAdditional = false) => {
    setAuthBusy(true);
    setAuthError('');
    setSessionTimedOut(false);
    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        currentUser = await signInWithGooglePopup();
        if (!currentUser) {
          return;
        }
      }

      const profileRef = doc(db, 'userProfiles', currentUser.uid);
      const existingProfSnap = await getDoc(profileRef).catch(() => null);
      const existingProf = existingProfSnap?.exists()
        ? (existingProfSnap.data() as { activeShopId?: string; shopIds?: string[] })
        : null;
      const existingShopIds = Array.from(
        new Set([
          ...(existingProf?.shopIds || []),
          ...(existingProf?.activeShopId ? [existingProf.activeShopId] : []),
        ])
      );

      // Prevent accidental overwrite when user already owns a shop
      if (existingShopIds.length > 0 && !forceAdditional) {
        setExistingShopCount(existingShopIds.length);
        setAuthError(
          'Your Google account is already linked to an existing shop. Click "Open Existing Shop" or confirm creating an additional branch.'
        );
        return;
      }

      const emailLower = resolveUserEmail(currentUser);
      const ownerDisplayName = (
        input.ownerName.trim() ||
        currentUser.displayName ||
        emailLower ||
        'Shop Owner'
      ).slice(0, 120);
      const shopId = makeSafeId('shop');
      const stateName = INDIAN_STATES[input.stateCode] || 'Maharashtra';

      const shopPayload: BusinessProfile & {
        createdAt: unknown;
        updatedAt: unknown;
      } = stripUndefined({
        id: shopId,
        ownerUid: currentUser.uid,
        companyName: input.companyName.trim().slice(0, 160),
        shopCategory: input.shopCategory.slice(0, 80),
        tagline: `${input.shopCategory} · GST Billing`.slice(0, 160),
        gstin: input.gstin.trim().toUpperCase().slice(0, 15),
        stateCode: input.stateCode,
        stateName,
        address: input.address.trim().slice(0, 300),
        phone: input.phone.trim().slice(0, 30),
        email: emailLower.slice(0, 200),
        upiId: input.upiId.trim().slice(0, 120),
        bankName: '',
        accountNo: '',
        ifsc: '',
        salePrefix: 'INV-',
        purchasePrefix: 'PUR-',
        terms: '1. Goods once sold will not be taken back.\n2. Subject to local jurisdiction.',
        nextSaleSeq: 1,
        nextPurchaseSeq: 1,
        nextVoucherSeq: 1,
        backupScheduleHours: 24,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const shopRef = doc(db, 'shops', shopId);
      const memberRef = doc(db, 'shops', shopId, 'members', currentUser.uid);
      const mergedShopIds = Array.from(new Set([...existingShopIds, shopId])).slice(0, 20);

      try {
        // 1. Create Shop document first so rules can verify ownerUid
        await setDoc(shopRef, shopPayload);
        // 2. Create Admin member record & user profile (preserving previous shopIds)
        const batch = writeBatch(db);
        batch.set(memberRef, {
          uid: currentUser.uid,
          email: emailLower,
          displayName: ownerDisplayName,
          role: 'admin',
          status: 'active',
          addedByUid: currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(profileRef, {
          uid: currentUser.uid,
          email: emailLower,
          displayName: ownerDisplayName,
          activeShopId: shopId,
          shopIds: mergedShopIds,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        // 3. Record audit log after member document exists in Firestore
        const logId = makeSafeId('log');
        await setDoc(doc(db, 'shops', shopId, 'auditLogs', logId), {
          id: logId,
          shopId,
          actorUid: currentUser.uid,
          actorName: ownerDisplayName,
          actorEmail: emailLower,
          actorRole: 'admin',
          action: 'CREATE',
          entityType: 'SHOP',
          entityId: shopId,
          entityName: input.companyName.trim().slice(0, 200),
          summary: `Registered new shop "${input.companyName.trim()}" (${input.shopCategory})`,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}`);
      }

      void makeInviteId;
      await resolveUserShop(currentUser);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Shop registration failed';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const refreshMembership = useCallback(async () => {
    if (auth.currentUser) {
      await resolveUserShop(auth.currentUser);
    }
  }, [resolveUserShop]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        activeShopId,
        member,
        role: member?.role || null,
        isAdmin: member?.role === 'admin',
        needsRegistration,
        existingShopCount,
        userShops,
        sessionTimedOut,
        secondsRemaining,
        authBusy,
        authError,
        clearAuthError,
        extendSession,
        loginWithGoogle,
        registerShop,
        switchShop,
        openExistingShop,
        logout,
        refreshMembership,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
