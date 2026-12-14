import React from "react";
import {
  Bike,
  Box,
  FileText,
  LayoutDashboard,
  MessageSquare,
  ReceiptText,
  RefreshCw,
  Settings,
  TrendingUp,
  Truck,
  WalletCards,
} from "lucide-react";
import "../styles/shared-sidebar.css";
import { SeasonalLogo } from './SeasonalLogo';

const groups = [
  [
    "PILOTAGE PARTENAIRE",
    [
      ["Accueil", LayoutDashboard, "dashboard"],
      ["Mes opérations", Truck, "orders"],
      ["Mon stock", Box, "stock"],
      ["Statistiques", TrendingUp, "statistics"],
    ],
  ],
  [
    "FINANCES & TRÉSORERIE",
    [
      ["Caisse de recouvrement", WalletCards, "collection"],
      ["Caisse frais de transport", Truck, "transport"],
      ["Caisse des gains", WalletCards, "earnings"],
      ["Suivi et relance", RefreshCw, "follow-up"],
      ["Relevé de compte complet", FileText, "statement"],
      ["SMS", MessageSquare, "sms"],
    ],
  ],
  [
    "GESTION COMMERCIALE",
    [
      ["Courses", Bike, "courses"],
      ["Paramètres", Settings, "settings"],
    ],
  ],
];

export function PartnerSidebar({ active, onNavigate, className = "" }) {
  return (
    <aside className={`shared-sidebar ${className}`}>
      <div className="shared-brand">
        <SeasonalLogo alt="Danni Express" />
        <div>
          <b>Danni Express</b>
          <small>VOUS CONFIEZ, NOUS LIVRONS.</small>
        </div>
      </div>
      <nav>
        {groups.map(([title, entries]) => (
          <section key={title}>
            <p>{title}</p>
            {entries.map(([label, Icon, view]) => (
                <button
                  key={label}
                  className={active === view ? "active" : ""}
                  onClick={() => onNavigate(view)}
                >
                  <Icon size={18} />
                  <span>{label}</span>
                </button>
            ))}
          </section>
        ))}
      </nav>
      <footer>
        <span />
        <div>
          <b>Serveur Connecté</b>
          <small>Relais Dispatch Danni</small>
        </div>
      </footer>
    </aside>
  );
}
