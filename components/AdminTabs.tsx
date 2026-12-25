import { ScrollText, Users } from "lucide-react";
import Link from "next/link";

/**
 * Les deux pages réservées à la Direction qui vont ensemble : qui a accès à quoi, et qui a fait quoi.
 * Affiché en haut de « Accès de l'équipe » et du « Journal », dans les Paramètres.
 */
export default function AdminTabs({ current }: { current: "acces" | "journal" }) {
  const tabs = [
    { key: "acces", href: "/parametres/acces", label: "Accès de l'équipe", Icon: Users },
    { key: "journal", href: "/parametres/journal", label: "Journal", Icon: ScrollText },
  ] as const;
  return (
    <nav data-onglets-direction aria-label="Accès de l'équipe et journal" className="mb-4 flex flex-wrap gap-1.5">
      {tabs.map(({ key, href, label, Icon }) => (
        <Link
          key={key}
          href={href}
          aria-current={key === current ? "page" : undefined}
          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${key === current ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}
        >
          <Icon size={15} /> {label}
        </Link>
      ))}
    </nav>
  );
}
