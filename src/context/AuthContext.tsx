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

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  activeShopId: string | null;
  member: ShopMember | null;
  role: UserRole | null;
  isAdmin: boolean;
  needsRegistration: boolean;
  sessionTimedOut: boolean;
  secondsRemaining: number;
  authBusy: boolean;
  authError: string;
  clearAuthError: () => void;
  extendSession: () => void;
  loginWithGoogle: () => Promise<void>;
  registerShop: (input: RegisterShopInput) => Promise<void>;
  logout: (timedOut?: boolean) => Promise<void>;
  refreshMembership: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeShopId, setActiveShopId] = useState<string | null>(null);
  const [member, setMember] = useState<ShopMember | null>(null);
  const [needsRegistration, setNeedsRegistration] = useState(false);
  const [sessionTimedOut, setSessionTimedOut] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(SESSION_TIMEOUT_SECONDS);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const lastActivityRef = useRef<number>(Date.now());

  const clearAuthError = () => setAuthError('');

  const extendSession = useCallback(() => {
    lastActivityRef.current = Date.now();
    setSecondsRemaining(SESSION_TIMEOUT_SECONDS);
  }, []);

  const logout = useCallback(async (timedOut = false) => {
    setActiveShopId(null);
    setMember(null);
    setNeedsRegistration(false);
    setSessionTimedOut(timedOut);
    setSecondsRemaining(SESSION_TIMEOUT_SECONDS);
    try {
      await signOut(auth);
    } catch {
      // ignore signOut failure
    }
  }, []);

  const resolveUserShop = useCallback(async (fbUser: User) => {
    const emailLower = (
      fbUser.email ||
      fbUser.providerData?.[0]?.email ||
      ''
    )
      .trim()
      .toLowerCase();

    // 1. Check pending staff invites for this user's email
    if (emailLower) {
      try {
        const invitesSnap = await getDocs(
          query(collection(db, 'shopInvites'), where('email', '==', emailLower))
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
          const resolvedName =
            fbUser.displayName || inv.displayName || emailLower || 'Staff Member';

          const batch = writeBatch(db);
          batch.set(memberRef, {
            uid: fbUser.uid,
            email: emailLower,
            displayName: resolvedName,
            role: inv.role,
            status: 'active',
            addedByUid: inv.invitedByUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(profileRef, {
            uid: fbUser.uid,
            email: emailLower,
            displayName: resolvedName,
            activeShopId: inv.shopId,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();

          const logId = makeSafeId('log');
          await setDoc(doc(db, 'shops', inv.shopId, 'auditLogs', logId), {
            id: logId,
            shopId: inv.shopId,
            actorUid: fbUser.uid,
            actorName: resolvedName,
            actorEmail: emailLower,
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
      setNeedsRegistration(true);
      return;
    }

    const profileData = profileSnap.data() as { activeShopId?: string };
    const shopId = profileData.activeShopId;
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
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      if (!fbUser) {
        setActiveShopId(null);
        setMember(null);
        setNeedsRegistration(false);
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

  const loginWithGoogle = async () => {
    setAuthBusy(true);
    setAuthError('');
    setSessionTimedOut(false);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await resolveUserShop(cred.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const registerShop = async (input: RegisterShopInput) => {
    setAuthBusy(true);
    setAuthError('');
    setSessionTimedOut(false);
    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        const cred = await signInWithPopup(auth, googleProvider);
        currentUser = cred.user;
      }

      const emailLower = (
        currentUser.email ||
        currentUser.providerData?.[0]?.email ||
        ''
      )
        .trim()
        .toLowerCase();
      const ownerDisplayName =
        input.ownerName.trim() || currentUser.displayName || emailLower || 'Shop Owner';
      const shopId = makeSafeId('shop');
      const stateName = INDIAN_STATES[input.stateCode] || 'Maharashtra';

      const shopPayload: BusinessProfile & {
        createdAt: unknown;
        updatedAt: unknown;
      } = stripUndefined({
        id: shopId,
        ownerUid: currentUser.uid,
        companyName: input.companyName.trim(),
        shopCategory: input.shopCategory,
        tagline: `${input.shopCategory} · GST Billing`,
        gstin: input.gstin.trim().toUpperCase(),
        stateCode: input.stateCode,
        stateName,
        address: input.address.trim(),
        phone: input.phone.trim(),
        email: emailLower,
        upiId: input.upiId.trim(),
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
      const profileRef = doc(db, 'userProfiles', currentUser.uid);

      try {
        // 1. Create Shop document first so rules can verify ownerUid
        await setDoc(shopRef, shopPayload);
        // 2. Create Admin member record & user profile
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
          entityName: input.companyName.trim(),
          summary: `Registered new shop "${input.companyName.trim()}" (${input.shopCategory})`,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}`);
      }

      // Check invite helper unused warning suppression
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
        sessionTimedOut,
        secondsRemaining,
        authBusy,
        authError,
        clearAuthError,
        extendSession,
        loginWithGoogle,
        registerShop,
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
