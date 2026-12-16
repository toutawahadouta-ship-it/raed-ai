import './globals.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Raed AI — استوديو الفيديو المجاني',
  description: 'اكتب فكرتك وطلع فيديو كامل بالعامية المصرية جاهز للريلز والتيك توك ويوتيوب. مجاني بالكامل وبدون تسجيل.',
};

export const viewport: Viewport = {
  themeColor: '#06030f',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
