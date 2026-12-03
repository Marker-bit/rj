"use client";

import type { User } from "lucia";
import {
  BarChartBig,
  BookHeartIcon,
  BookIcon,
  HouseIcon,
  Menu,
  MessageCircleQuestion,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ModeToggle } from "../mode-toggle";
import { Skeleton } from "../ui/skeleton";
import { Tabs } from "../ui/vercel-tabs";
import NewspaperButton from "./bars/newspaper-button";
import {
  type BuildInfo,
  LogoWithBuildTooltip,
  MobileBuildFooter,
} from "./build-badge";
import { StreakButton } from "./bars/streak-button";
import UserMenu from "./bars/user-menu";

const appLinks = [
  { href: "/home", label: "Главная", icon: HouseIcon },
  { href: "/books", label: "Книги", icon: BookIcon },
  { href: "/journal", label: "Журнал", icon: BarChartBig },
  { href: "/groups", label: "Группы", icon: Users },
];

const adminLinks = [
  { href: "/admin", label: "Главная", icon: HouseIcon },
  { href: "/admin/books", label: "Книги", icon: BookIcon },
  { href: "/admin/support", label: "Поддержка", icon: MessageCircleQuestion },
  { href: "/admin/users", label: "Пользователи", icon: Users },
  {
    href: "/admin/recommendations",
    label: "Рекомендации",
    icon: BookHeartIcon,
  },
];

export default function NavBar({
  auth,
  build,
  admin = false,
}: {
  admin?: boolean;
  auth: Promise<{ user: User; unread: number } | { user: null; unread: null }>;
  build: BuildInfo;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const navigationLinks = admin ? adminLinks : appLinks;
  // Admin links nest under /admin, so only an exact match is active there.
  const isActive = (href: string) =>
    pathname === href || (!admin && pathname.startsWith(`${href}/`));

  return (
    <header
      className={cn(
        "border-b px-4 md:px-6 sticky top-0 z-50",
        admin ? "bg-background" : "bg-background/50 backdrop-blur-xl",
      )}
    >
      <div className="flex h-16 items-center justify-between gap-4">
        {/* Left side */}
        <div className="flex flex-1 items-center gap-2">
          {/* Mobile menu trigger */}
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger suppressHydrationWarning asChild>
              <Button
                className="group size-8 md:hidden"
                variant="ghost"
                size="icon"
                aria-label="Открыть меню навигации"
              >
                <Menu className="text-muted-foreground" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              className={cn("p-1 md:hidden", admin ? "w-48" : "w-44")}
            >
              <nav className="flex flex-col gap-0.5">
                {navigationLinks.map((link) => {
                  const Icon = link.icon;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setMenuOpen(false)}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground",
                        isActive(link.href) &&
                          "bg-accent font-medium text-accent-foreground",
                      )}
                    >
                      <Icon
                        size={16}
                        className="text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span>{link.label}</span>
                    </Link>
                  );
                })}
              </nav>
              <MobileBuildFooter build={build} />
            </PopoverContent>
          </Popover>
          {/* Logo */}
          <div className="flex items-center">
            <LogoWithBuildTooltip
              build={build}
              className={
                admin ? "hover:bg-muted-foreground/10" : "hover:bg-accent"
              }
            />
          </div>
        </div>
        {/* Middle area */}
        {admin ? (
          <nav className="flex items-center gap-2 max-md:hidden">
            {navigationLinks.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 font-medium text-foreground transition-colors hover:text-primary",
                  isActive(href) && "text-primary",
                )}
              >
                <Icon
                  size={16}
                  className="text-muted-foreground"
                  aria-hidden="true"
                />
                <span>{label}</span>
              </Link>
            ))}
          </nav>
        ) : (
          <Tabs
            tabs={navigationLinks.map((link) => ({ id: link.href, ...link }))}
            className="max-md:hidden"
          />
        )}
        {/* Right side */}
        <div className="flex flex-1 items-center justify-end gap-2">
          {!admin && (
            <Suspense fallback={<Skeleton className="h-9 w-14 rounded-full" />}>
              <StreakButton />
            </Suspense>
          )}
          <ModeToggle />
          {!admin && <NewspaperButton />}
          <Suspense fallback={<Skeleton className="h-8 w-8 rounded-full" />}>
            <UserMenu admin={admin} auth={auth} />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
