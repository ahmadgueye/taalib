"use client";

import type { ReactNode } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type MemorizationTab = "apercu" | "juz" | "sourates";

// Onglets de /memorisation, comme ceux de /compte : l'onglet ouvert est
// reflété dans l'URL (?onglet=) sans recharger la page, pour qu'un
// rechargement ou un lien le conserve. Chaque onglet tient à peu près sur un
// écran de téléphone.
export function MemorizationTabs({
  defaultTab,
  apercu,
  juz,
  sourates,
}: {
  defaultTab: MemorizationTab;
  apercu: ReactNode;
  juz: ReactNode;
  sourates: ReactNode;
}) {
  function handleChange(value: MemorizationTab) {
    const url = new URL(window.location.href);
    if (value === "apercu") url.searchParams.delete("onglet");
    else url.searchParams.set("onglet", value);
    window.history.replaceState(null, "", url);
  }

  return (
    <Tabs
      defaultValue={defaultTab}
      onValueChange={(value) => handleChange(value as MemorizationTab)}
      className="gap-6"
    >
      <TabsList>
        <TabsTrigger value="apercu" className="px-3">
          Aperçu
        </TabsTrigger>
        <TabsTrigger value="juz" className="px-3">
          Juz
        </TabsTrigger>
        <TabsTrigger value="sourates" className="px-3">
          Sourates
        </TabsTrigger>
      </TabsList>
      <TabsContent value="apercu">{apercu}</TabsContent>
      <TabsContent value="juz">{juz}</TabsContent>
      <TabsContent value="sourates">{sourates}</TabsContent>
    </Tabs>
  );
}
