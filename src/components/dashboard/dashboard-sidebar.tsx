"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Calendar,
  ClipboardCheck,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  Menu,
  Link as LinkIcon,
  Quote,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { StaffModeSwitch } from "@/components/layout/staff-mode-switch";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SignOutButton } from "@/components/dashboard/sign-out-button";
import { cn, isNavActive } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  // Autres sections rattachées à ce lien (les thématiques vivent dans leur
  // cours).
  alsoActiveFor?: string[];
};
type NavGroup = { label: string; items: NavItem[]; adminOnly?: boolean };

// Regroupés par usage plutôt qu'une longue liste à plat.
const navGroups: NavGroup[] = [
  {
    label: "Enseignement",
    items: [
      {
        href: "/dashboard/cours",
        label: "Cours",
        icon: BookOpen,
        alsoActiveFor: ["/dashboard/thematiques"],
      },
      { href: "/dashboard/ressources", label: "Ressources", icon: LinkIcon },
      { href: "/dashboard/quiz", label: "Quiz", icon: HelpCircle },
      { href: "/dashboard/seances", label: "Séances", icon: Calendar },
    ],
  },
  {
    label: "Hadiths",
    items: [
      { href: "/dashboard/hadiths", label: "Hadiths", icon: Quote },
      { href: "/dashboard/rapporteurs", label: "Rapporteurs", icon: UserRound },
    ],
  },
  {
    label: "Gestion",
    adminOnly: true,
    items: [
      { href: "/dashboard/classes", label: "Classes", icon: GraduationCap },
      {
        href: "/dashboard/corrections",
        label: "Corrections",
        icon: ClipboardCheck,
      },
      { href: "/dashboard/utilisateurs", label: "Utilisateurs", icon: Users },
    ],
  },
];

function NavLink({
  item: { href, label, icon: Icon },
  active,
  count = 0,
}: {
  item: NavItem;
  active: boolean;
  // Pastille : éléments en attente (copies à corriger).
  count?: number;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2 px-2 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground",
        active && "bg-muted font-medium text-foreground"
      )}
    >
      <Icon className="size-4" />
      {label}
      {count > 0 && (
        <span
          className="ml-auto min-w-5 rounded-full bg-chart-1 px-1.5 text-center text-xs font-semibold text-white tabular-nums"
          aria-label={`${count} en attente`}
        >
          {count}
        </span>
      )}
    </Link>
  );
}

type SidebarProps = { isAdmin: boolean; pendingCopies?: number };

function SidebarContent({ isAdmin, pendingCopies = 0 }: SidebarProps) {
  const pathname = usePathname();

  return (
    <>
      <div>
        <Link
          href="/"
          lang="ar"
          className="mb-8 block text-left font-logo-arabic text-2xl font-bold tracking-tight"
        >
          طالب
        </Link>
        <StaffModeSwitch current="dashboard" className="mb-6" />
        <nav className="flex flex-col gap-5 text-sm">
          <NavLink
            item={{
              href: "/dashboard",
              label: "Tableau de bord",
              icon: LayoutDashboard,
            }}
            active={isNavActive(pathname, "/dashboard", true)}
          />
          {navGroups
            .filter((g) => isAdmin || !g.adminOnly)
            .map((group) => (
              <div key={group.label} className="flex flex-col gap-1">
                <p className="px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground/70 uppercase">
                  {group.label}
                </p>
                {group.items.map((item) => (
                  <NavLink
                    key={item.href}
                    item={item}
                    count={
                      item.href === "/dashboard/corrections" ? pendingCopies : 0
                    }
                    active={[item.href, ...(item.alsoActiveFor ?? [])].some(
                      (href) => isNavActive(pathname, href)
                    )}
                  />
                ))}
              </div>
            ))}
        </nav>
      </div>
      <div className="mt-6 flex items-center gap-2">
        <SignOutButton className="flex-1" />
        <ThemeToggle />
      </div>
    </>
  );
}

export function DashboardSidebar({ isAdmin, pendingCopies }: SidebarProps) {
  const pathname = usePathname();
  // Le menu mobile est ouvert pour une page donnée : il se referme dès que
  // l'on navigue, sans effet à synchroniser.
  const [openOn, setOpenOn] = useState<string | null>(null);

  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col justify-between overflow-y-auto border-r p-4 md:flex">
        <SidebarContent isAdmin={isAdmin} pendingCopies={pendingCopies} />
      </aside>

      {/* Sur mobile, la navigation se replie dans un menu latéral. */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b bg-background px-4 py-2 md:hidden">
        <Link
          href="/"
          lang="ar"
          className="font-logo-arabic text-xl font-bold tracking-tight"
        >
          طالب
        </Link>
        <Sheet
          open={openOn === pathname}
          onOpenChange={(open) => setOpenOn(open ? pathname : null)}
        >
          <SheetTrigger
            render={
              <Button variant="ghost" size="icon" aria-label="Ouvrir le menu" />
            }
          >
            <Menu className="size-5" />
          </SheetTrigger>
          <SheetContent
            side="left"
            className="w-64 justify-between overflow-y-auto p-4"
          >
            <SheetTitle className="sr-only">Menu du dashboard</SheetTitle>
            <SidebarContent isAdmin={isAdmin} pendingCopies={pendingCopies} />
          </SheetContent>
        </Sheet>
      </header>
    </>
  );
}
