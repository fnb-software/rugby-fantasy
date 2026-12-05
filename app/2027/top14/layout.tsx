import type { Metadata } from "next";
import NavBar from "./NavBarRenderer";
import { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Top 14 fantasy",
  description: "Explore fantasy insights",
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    // no <main> here: the root layout has one, and a second doubled its padding
    <>
      <NavBar />
      {children}
    </>
  );
}
