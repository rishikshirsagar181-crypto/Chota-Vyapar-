import { TaxMode } from '../types/erp';

export const INDIAN_STATES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function validateGSTIN(gstin: string): boolean {
  const cleaned = gstin.trim().toUpperCase();
  if (!cleaned) return true; // Optional for unregistered B2C
  return GSTIN_REGEX.test(cleaned) && Boolean(INDIAN_STATES[cleaned.slice(0, 2)]);
}

export function extractStateFromGSTIN(gstin: string): {
  stateCode: string;
  stateName: string;
} | null {
  const cleaned = gstin.trim().toUpperCase();
  if (cleaned.length < 2) return null;
  const code = cleaned.slice(0, 2);
  const name = INDIAN_STATES[code];
  if (!name) return null;
  return { stateCode: code, stateName: name };
}

export function determineTaxMode(sellerStateCode: string, partyStateCode: string): TaxMode {
  if (!sellerStateCode || !partyStateCode) return 'CGST_SGST';
  return sellerStateCode === partyStateCode ? 'CGST_SGST' : 'IGST';
}

export function formatINR(amount: number, showDecimals = true): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(safe);
}

export function formatNumberIN(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function numberToIndianWords(amount: number): string {
  const num = Math.round(Math.abs(amount));
  if (num === 0) return 'Rupees Zero Only';

  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
  };

  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const hundred = Math.floor((num % 1000) / 100);
  const rest = num % 100;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ones[hundred]} Hundred`);
  if (rest) parts.push(`${parts.length ? 'and ' : ''}${twoDigits(rest)}`);

  return `Rupees ${parts.join(' ')} Only`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function formatDateIN(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function formatExpiryMY(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length < 2) return isoDate;
  return `${parts[1]}/${parts[0].slice(2)}`;
}

export function getExpiryStatus(
  expiryISO: string,
  todayISO: string = getTodayISO()
): { status: 'expired' | 'expiring_soon' | 'ok'; daysLeft: number } {
  const exp = new Date(expiryISO + 'T00:00:00').getTime();
  const cur = new Date(todayISO + 'T00:00:00').getTime();
  const daysLeft = Math.ceil((exp - cur) / (1000 * 60 * 60 * 24));
  if (daysLeft < 0) return { status: 'expired', daysLeft };
  if (daysLeft <= 60) return { status: 'expiring_soon', daysLeft };
  return { status: 'ok', daysLeft };
}

export function buildUPIUri(params: {
  pa: string;
  pn: string;
  am: number;
  tn: string;
}): string {
  const cleanPa = params.pa.trim();
  if (!cleanPa) return '';
  const cleanPn = encodeURIComponent(params.pn.trim() || 'Merchant');
  const amount = Math.max(0, params.am).toFixed(2);
  const note = encodeURIComponent(params.tn);
  return `upi://pay?pa=${cleanPa}&pn=${cleanPn}&am=${amount}&tn=${note}&cu=INR`;
}

export function isDecimalUnit(unit: string): boolean {
  const u = unit.trim().toUpperCase();
  return ['KG', 'LTR', 'GM', 'G', 'ML', 'MTR', 'FT', 'TON', 'QTL'].includes(u);
}

export function formatWhatsAppPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppBillUrl(params: {
  phone?: string;
  shopName: string;
  invoiceNo: string;
  date: string;
  partyName: string;
  grandTotal: number;
  paidAmount: number;
  balanceAmount: number;
  upiId?: string;
  isReturn?: boolean;
}): string {
  const lines = [
    `*${params.shopName}*`,
    `${params.isReturn ? 'Credit Note' : 'Tax Invoice'}: *${params.invoiceNo}*`,
    `Date: ${formatDateIN(params.date)}`,
    `Party: ${params.partyName}`,
    `Total Amount: *${formatINR(params.grandTotal)}*`,
    `Paid: ${formatINR(params.paidAmount)}`,
  ];
  if (params.balanceAmount > 0.01) {
    lines.push(`Balance Due: *${formatINR(params.balanceAmount)}*`);
  }
  if (params.upiId?.trim() && params.balanceAmount > 0.01) {
    lines.push(`Pay via UPI: ${params.upiId.trim()}`);
  }
  lines.push('Thank you for your business!');
  const text = encodeURIComponent(lines.join('\n'));
  const waPhone = params.phone ? formatWhatsAppPhone(params.phone) : '';
  return waPhone ? `https://wa.me/${waPhone}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function buildWhatsAppReminderUrl(params: {
  phone?: string;
  shopName: string;
  partyName: string;
  amount: number;
  type: 'Dr' | 'Cr';
  upiId?: string;
}): string {
  const lines = [
    `Namaste ${params.partyName},`,
    `Friendly reminder from *${params.shopName}*:`,
    params.type === 'Dr'
      ? `Your pending Khata balance is *${formatINR(params.amount)}*.`
      : `Your current Khata credit balance is *${formatINR(params.amount)}*.`,
  ];
  if (params.type === 'Dr' && params.upiId?.trim()) {
    lines.push(`You can pay anytime via UPI ID: *${params.upiId.trim()}*`);
  }
  lines.push('Thank you!');
  const text = encodeURIComponent(lines.join('\n'));
  const waPhone = params.phone ? formatWhatsAppPhone(params.phone) : '';
  return waPhone ? `https://wa.me/${waPhone}?text=${text}` : `https://wa.me/?text=${text}`;
}

/**
 * Compresses an uploaded image file onto a square/bounded canvas so it fits cleanly
 * inside Firestore documents (< 45 KB data URL) without external storage latency.
 */
export function compressImageToDataUrl(
  file: File,
  maxSize = 180,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL('image/webp', quality);
        if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > 45000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        }
        if (dataUrl.length > 52000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.5);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function parseCSVRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let curRow: string[] = [];
  let curCell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        curCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        curCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        curRow.push(curCell.trim());
        curCell = '';
      } else if (ch === '\r' && next === '\n') {
        curRow.push(curCell.trim());
        if (curRow.some((c) => c !== '')) rows.push(curRow);
        curRow = [];
        curCell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        curRow.push(curCell.trim());
        if (curRow.some((c) => c !== '')) rows.push(curRow);
        curRow = [];
        curCell = '';
      } else {
        curCell += ch;
      }
    }
  }
  if (curCell !== '' || curRow.length > 0) {
    curRow.push(curCell.trim());
    if (curRow.some((c) => c !== '')) rows.push(curRow);
  }
  return rows;
}

export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number): string => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ].join('\n');

  // UTF-8 BOM ensures Excel opens ₹ and Indian characters cleanly
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
