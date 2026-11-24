"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type { RecitationStudent } from "@/lib/db/queries/recitation-remarks";

// Rendu seulement pour un admin (décidé côté serveur dans /coran) : ouvre le
// mode marquage pour l'élève choisi, en gardant la sourate affichée.
export function RecitationStudentPicker({
  students,
  label = "Marquer une récitation",
  variant = "outline",
}: {
  students: RecitationStudent[];
  label?: string;
  variant?: "outline" | "ghost";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  function select(studentId: string) {
    setOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.set("eleve", studentId);
    router.push(`${url.pathname}${url.search}`);
  }

  return (
    <>
      <Button
        variant={variant}
        size="sm"
        className="gap-1.5"
        onClick={() => setOpen(true)}
      >
        <ClipboardCheck />
        <span className="hidden sm:inline">{label}</span>
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Choisir un élève"
        description="L'élève qui récite"
      >
        <CommandInput placeholder="Nom ou e-mail de l'élève" />
        <CommandList>
          <CommandEmpty>Aucun élève trouvé.</CommandEmpty>
          <CommandGroup heading="Élèves">
            {students.map((student) => (
              <CommandItem
                key={student.id}
                value={`${student.name} ${student.email}`}
                onSelect={() => select(student.id)}
              >
                <span className="truncate">{student.name}</span>
                {student.name !== student.email && (
                  <span className="ml-auto truncate text-xs text-muted-foreground">
                    {student.email}
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
