import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface UPIQRCodeProps {
  value: string;
  size?: number;
}

export const UPIQRCode: React.FC<UPIQRCodeProps> = ({ value, size = 104 }) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="border border-slate-300 bg-slate-50 flex items-center justify-center text-[10px] text-slate-400"
      >
        QR
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt="UPI Payment QR Code"
      width={size}
      height={size}
      className="border border-slate-200 rounded bg-white"
    />
  );
};
