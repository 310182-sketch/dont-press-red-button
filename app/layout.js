import "./globals.css";

export const metadata = {
  title: "不要按紅色按鈕！",
  description: "邀請朋友一起挑戰，看誰能忍住不按紅色按鈕。",
};

export default function RootLayout({ children }) {
  return <html lang="zh-Hant"><body>{children}</body></html>;
}
