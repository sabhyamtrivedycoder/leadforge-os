"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Mail, Plus, Send, ShieldCheck, Trash2, Webhook } from "lucide-react";

interface OutboxMsg {
  id: string;
  company_name: string;
  channel: string;
  to_address: string;
  subject: string | null;
  status: string;
  unsubscribe_token: string;
  created_at: string;
}

interface WebhookRow {
  id: string;
  event_type: string;
  event_id: string;
  target_url: string;
  signature_sha256: string;
  status: string;
  created_at: string;
}

interface SuppressionRow {
  id: string;
  email: string | null;
  canonical_domain: string | null;
  reason: string;
  created_at: string;
}

export default function CompliancePage() {
  const [messages, setMessages] = useState<OutboxMsg[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [suppressions, setSuppressions] = useState<SuppressionRow[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [newEmail, setNewEmail] = useState("");
  const [newDomain, setNewDomain] = useState("");
  const [newReason, setNewReason] = useState("Opt-out / DNC");
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [oRes, sRes, stRes] = await Promise.all([
      fetch("/api/outbox", { cache: "no-store" }),
      fetch("/api/suppression", { cache: "no-store" }),
      fetch("/api/settings", { cache: "no-store" }),
    ]);
    if (oRes.ok) {
      const d = await oRes.json();
      setMessages(d.messages || []);
      setWebhooks(d.webhooks || []);
    }
    if (sRes.ok) {
      const d = await sRes.json();
      setSuppressions(d.entries || []);
    }
    if (stRes.ok) {
      const d = await stRes.json();
      setSettings(d.settings || {});
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function addSuppression(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/suppression", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: newEmail || undefined, domain: newDomain || undefined, reason: newReason }),
    });
    if (res.ok) {
      setNewEmail("");
      setNewDomain("");
      await loadAll();
    }
  }

  async function removeSuppression(id: string) {
    await fetch(`/api/suppression?id=${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function sendTestWebhook() {
    await fetch("/api/outbox", { method: "POST" });
    await loadAll();
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaveMsg(null);
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (res.ok) {
      setSaveMsg("Settings saved securely (secrets remain masked).");
      await loadAll();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="text-[11px] font-mono uppercase tracking-wider text-[#8A887F]">
          GDPR / CAN-SPAM / DPDP India | Safe Local Outbox & BYOK
        </div>
        <h1 className="text-[24px] font-semibold tracking-tight mt-0.5">Compliance, Outbox & Settings</h1>
      </div>

      {/* Compliance summary strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { title: "GDPR (EU / EEA / UK)", desc: "Legitimate interest notice, RFC 8058 unsubscribe token, and one-click lead erasure." },
          { title: "CAN-SPAM (US)", desc: "Accurate sender headers, configured physical mailing address footer, and opt-out enforcement." },
          { title: "DPDP Act (India)", desc: "Public listing provenance tracking, consent basis tags, and DNC suppression list." },
        ].map((c) => (
          <div key={c.title} className="p-4 rounded-xl bg-white border border-[#E4E3DC]">
            <div className="flex items-center gap-2 font-semibold text-[13px]">
              <ShieldCheck className="w-4 h-4 text-[#059669]" /> {c.title}
            </div>
            <p className="text-[12px] text-[#5C5B55] mt-1">{c.desc}</p>
          </div>
        ))}
      </div>

      {/* Safe Outbox */}
      <div className="rounded-xl bg-white border border-[#E4E3DC] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E3DC] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold inline-flex items-center gap-2">
            <Mail className="w-4 h-4" /> Safe Local Outbox Simulator ({messages.length})
          </h2>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#ECFDF5] text-[#065F46]">
            Zero accidental live spam
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-[#E4E3DC] bg-[#FAFAF8] text-[11px] font-mono uppercase text-[#8A887F]">
                <th className="p-3">Lead</th>
                <th className="p-3">Channel</th>
                <th className="p-3">Recipient</th>
                <th className="p-3">Subject</th>
                <th className="p-3">Status</th>
                <th className="p-3">Unsub Token</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E3DC]">
              {messages.map((m) => (
                <tr key={m.id}>
                  <td className="p-3 font-medium">{m.company_name}</td>
                  <td className="p-3 font-mono uppercase text-[11px]">{m.channel}</td>
                  <td className="p-3 font-mono text-[11px]">{m.to_address}</td>
                  <td className="p-3 text-[#5C5B55] max-w-[260px] truncate">{m.subject || "-"}</td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${
                      m.status === "simulated_sent"
                        ? "bg-[#ECFDF5] text-[#065F46]"
                        : "bg-[#FEF2F2] text-[#B91C1C]"
                    }`}>
                      {m.status}
                    </span>
                  </td>
                  <td className="p-3 font-mono text-[11px] text-[#8A887F]">{m.unsubscribe_token.slice(0, 10)}...</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* HMAC Webhooks + Suppression List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-xl bg-white border border-[#E4E3DC] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold inline-flex items-center gap-2">
              <Webhook className="w-4 h-4" /> HMAC-SHA256 Webhook Log
            </h2>
            <button onClick={sendTestWebhook} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4E3DC] text-[11px] font-medium hover:bg-[#F1F0EC] cursor-pointer">
              <Send className="w-3 h-3" /> Send Test Ping
            </button>
          </div>
          <div className="space-y-2 max-h-[260px] overflow-y-auto">
            {webhooks.map((w) => (
              <div key={w.id} className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E4E3DC] text-[11px] font-mono space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#141413]">{w.event_type}</span>
                  <span className="text-[#059669]">{w.status}</span>
                </div>
                <div className="text-[#8A887F] truncate">sig: sha256={w.signature_sha256}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white border border-[#E4E3DC] space-y-3">
          <h2 className="text-[15px] font-semibold">Suppression / Do-Not-Contact List</h2>
          <form onSubmit={addSuppression} className="grid grid-cols-2 gap-2 text-[12px]">
            <input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Email to suppress" className="px-2.5 py-1.5 rounded border border-[#E4E3DC] bg-[#FAFAF8]" />
            <input value={newDomain} onChange={(e) => setNewDomain(e.target.value)} placeholder="Or domain (acme.com)" className="px-2.5 py-1.5 rounded border border-[#E4E3DC] bg-[#FAFAF8]" />
            <input value={newReason} onChange={(e) => setNewReason(e.target.value)} placeholder="Reason" className="px-2.5 py-1.5 rounded border border-[#E4E3DC] bg-[#FAFAF8]" />
            <button type="submit" className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-[#141413] text-white font-medium cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Suppress
            </button>
          </form>
          <div className="divide-y divide-[#E4E3DC] border border-[#E4E3DC] rounded-lg max-h-[190px] overflow-y-auto">
            {suppressions.map((s) => (
              <div key={s.id} className="px-3 py-2 flex items-center justify-between text-[12px] gap-2">
                <div className="min-w-0">
                  <div className="font-mono font-medium truncate">{s.email || s.canonical_domain}</div>
                  <div className="text-[11px] text-[#8A887F] truncate">{s.reason}</div>
                </div>
                <button onClick={() => removeSuppression(s.id)} className="p-1 text-[#8A887F] hover:text-[#B91C1C] cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* BYOK Settings */}
      <form onSubmit={saveSettings} className="p-5 rounded-xl bg-white border border-[#E4E3DC] space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4" />
          <h2 className="text-[15px] font-semibold">Sender Profile & Optional BYOK API Keys</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
          {[
            { key: "sender_name", label: "Sender Name", secret: false },
            { key: "sender_org", label: "Organization", secret: false },
            { key: "physical_address", label: "Physical Mailing Address (CAN-SPAM)", secret: false },
            { key: "webhook_url", label: "Outbound Webhook URL", secret: false },
            { key: "hunter_api_key", label: "Hunter.io API Key (Optional BYOK)", secret: true },
            { key: "apollo_api_key", label: "Apollo.io API Key (Optional BYOK)", secret: true },
            { key: "github_api_key", label: "GitHub Token (Raises limit to 5k/hr)", secret: true },
            { key: "llm_api_key", label: "LLM API Key (Optional BYOK)", secret: true },
          ].map((f) => (
            <div key={f.key}>
              <label className="block text-[11px] text-[#5C5B55] mb-1">{f.label}</label>
              <input
                type={f.secret ? "password" : "text"}
                autoComplete="off"
                placeholder={f.secret ? "Optional — leave blank for zero-key mode" : ""}
                value={settings[f.key] || ""}
                onChange={(e) => setSettings({ ...settings, [f.key]: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E4E3DC] bg-[#FAFAF8] font-mono"
              />
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#141413] text-white text-[13px] font-medium cursor-pointer">
            Save Configuration
          </button>
          {saveMsg && <span className="text-[12px] text-[#059669]">{saveMsg}</span>}
        </div>
      </form>
    </div>
  );
}
