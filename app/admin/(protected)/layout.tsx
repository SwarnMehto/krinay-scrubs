import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ClipboardList, KeyRound, Newspaper, Package, Star } from "lucide-react";

import { getAdminSession } from "@/lib/admin-auth";
import { connectDatabase } from "@/lib/mongodb";
import Admin from "@/models/Admin";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session =
    await getAdminSession();

  if (!session) {
    redirect("/admin/login");
  }

  await connectDatabase();

  const admin =
    await Admin.findOne({
      _id: session.adminId,
      isActive: true,
    }).select("_id");

  if (!admin) {
    redirect("/admin/login");
  }

  const links = [
    { href: "/admin/inventory", label: "Inventory", Icon: Package },
    { href: "/admin/orders", label: "Orders", Icon: ClipboardList },
    { href: "/admin/blogs", label: "Blogs", Icon: Newspaper },
    { href: "/admin/reviews", label: "Review Management", Icon: Star },
    { href: "/admin/change-password", label: "Change Password", Icon: KeyRound },
  ];
  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <aside className="border-b border-slate-200 bg-white p-4 lg:min-h-screen lg:w-56 lg:shrink-0 lg:border-b-0 lg:border-r">
        <p className="mb-4 text-xs font-black uppercase tracking-widest text-[#922424]">Krinay Admin</p>
        <nav aria-label="Admin navigation" className="flex gap-2 overflow-x-auto lg:flex-col">
          {links.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-red-50 hover:text-[#922424]">
              <Icon size={17} />{label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}