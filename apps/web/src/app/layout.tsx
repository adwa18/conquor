import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Conquor - Ethiopian Card Game",
  description: "Official Ethiopian Conquor card game Telegram Mini App",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <script src="https://telegram.org/js/telegram-web-app.js" async />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
