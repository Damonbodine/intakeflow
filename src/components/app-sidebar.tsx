"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import {
  LayoutDashboard,
  Users,
  FolderKanban,
  FileText,
  ListOrdered,
  ClipboardCheck,
  UserCog,
  Bell,
  ShieldCheck,
  BarChart3,
  Search,
  GraduationCap,
  Mail,
  FileSignature,
  HandCoins,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { withPreservedDemoQuery } from "@/lib/demo";
import { UserButton } from "@clerk/nextjs";

type NavItem = { label: string; href: string; icon: typeof FileText; adminOnly?: boolean };

const navItems: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Clients", href: "/clients", icon: Users },
  { label: "Programs", href: "/programs", icon: FolderKanban },
  { label: "Applications", href: "/applications", icon: FileText },
  { label: "Waitlist", href: "/waitlist", icon: ListOrdered },
  { label: "Screening", href: "/screening", icon: ClipboardCheck },
  { label: "Enrollments", href: "/enrollments", icon: GraduationCap },
  { label: "Staff", href: "/staff", icon: UserCog },
  { label: "Reports", href: "/reports", icon: BarChart3 },
  { label: "Funder Report", href: "/reports/funders", icon: HandCoins },
  { label: "Outbox", href: "/outbox", icon: Mail },
  { label: "Consent Text", href: "/consent", icon: FileSignature, adminOnly: true },
  { label: "Audit Log", href: "/audit-log", icon: ShieldCheck, adminOnly: true },
  { label: "Users", href: "/users", icon: UserCog, adminOnly: true },
];

// Client Users only get their own applications and the public program list.
const clientNavItems: NavItem[] = [
  { label: "My Applications", href: "/my-applications", icon: FileText },
  { label: "Programs", href: "/programs", icon: FolderKanban },
];

export function AppSidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const user = useQuery(api.users.getCurrentUser);
  const unreadCount = useQuery(
    api.notifications.getUnreadCount,
    user?._id ? { userId: user._id } : "skip"
  );
  const isStaff = user?.role === "Admin" || user?.role === "ProgramManager" || user?.role === "IntakeWorker";
  const visibleItems = isStaff
    ? navItems.filter((item) => !item.adminOnly || user?.role === "Admin")
    : clientNavItems;

  return (
    <aside className="flex h-screen w-64 flex-col border-r border-sidebar-border bg-sidebar">
      <div className="flex h-16 items-center gap-2 border-b border-sidebar-border px-6">
        <FolderKanban className="h-6 w-6 text-sidebar-primary" />
        <span className="text-lg font-semibold text-sidebar-foreground">IntakeFlow</span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleItems.map((item) => {
          const matches = (href: string) => pathname === href || pathname.startsWith(href + "/");
          // Highlight only the most specific match ("/reports/funders" over "/reports").
          const isActive =
            matches(item.href) && !visibleItems.some((other) => other.href.length > item.href.length && matches(other.href));
          return (
            <Link
              key={item.href}
              href={withPreservedDemoQuery(item.href, searchParams)}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground"
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        <Link href={withPreservedDemoQuery("/notifications", searchParams)}>
          <Button variant="ghost" className="w-full justify-start gap-3 text-sidebar-foreground">
            <Bell className="h-4 w-4" />
            Notifications
            {typeof unreadCount === "number" && unreadCount > 0 && (
              <Badge className="ml-auto bg-primary text-primary-foreground text-xs px-1.5 py-0.5">
                {unreadCount}
              </Badge>
            )}
          </Button>
        </Link>
        {isStaff && (
          <Link href={withPreservedDemoQuery("/search", searchParams)}>
            <Button variant="ghost" className="w-full justify-start gap-3 text-sidebar-foreground">
              <Search className="h-4 w-4" />
              Search
            </Button>
          </Link>
        )}
        <div className="flex items-center gap-3 px-3 pt-3">
          <UserButton />
          <span className="truncate text-sm text-sidebar-foreground">{user?.name}</span>
        </div>
      </div>
    </aside>
  );
}
