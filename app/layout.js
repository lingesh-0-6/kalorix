import "./globals.css";

export const metadata = {
  title: "Kalorix",
  description: "Snap your Indian meal, get calories, vitamins and minerals",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f97316",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
