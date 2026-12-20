import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { MessageCircle, X, Send, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/features/shared/helpers/messages";
import { submitContactForm } from "@/features/contact/api";

type ChatSettings = {
  enabled: boolean;
  position: "left" | "right";
  button_label: string;
  button_color: string;
  mode: "form" | "link" | "whatsapp";
  link_url: string;
  whatsapp_number: string;
  form_title: string;
  form_placeholder: string;
};

export default function LiveChatWidget() {
  const [settings, setSettings] = useState<ChatSettings | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await supabase.from("live_chat_settings").select("*").eq("id", true).single();
        if (data?.enabled) setSettings(data as unknown as ChatSettings);
      } catch {
        // ignore
      }
    };
    void load();
  }, []);

  if (!settings) return null;

  const handleSend = async () => {
    if (!message.trim()) return;
    setSending(true);
    try {
      await submitContactForm({
        name: name || "Live Chat",
        email: email.trim(),
        subject: "Wiadomość z czatu",
        message: message.trim(),
      });
      notify.success("Wiadomość wysłana");
      setOpen(false);
      setMessage("");
    } catch {
      notify.error("Nie udało się wysłać wiadomości");
    } finally {
      setSending(false);
    }
  };

  const openLink = () => {
    if (settings.mode === "whatsapp") {
      window.open(`https://wa.me/${settings.whatsapp_number}?text=${encodeURIComponent(message)}`, "_blank");
    } else if (/^https:\/\//i.test(settings.link_url)) {
      window.open(settings.link_url, "_blank", "noopener,noreferrer");
    }
  };

  const positionClass = settings.position === "left" ? "left-4" : "right-4";

  return (
    <div className={`fixed bottom-4 z-50 ${positionClass} flex flex-col items-end gap-2`}>
      {open && settings.mode === "form" && (
        <Card className="w-80 p-4 shadow-xl">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold">{settings.form_title}</h3>
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setOpen(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="space-y-2">
            <Input placeholder="Imię" value={name} onChange={(e) => setName(e.target.value)} />
            <Input placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Textarea
              placeholder={settings.form_placeholder}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
            />
            <Button className="w-full" size="sm" onClick={handleSend} disabled={sending || !message.trim()}>
              {sending ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : <Send className="mr-2 h-3 w-3" />}
              Wyślij
            </Button>
          </div>
        </Card>
      )}

      {open && settings.mode !== "form" && (
        <Card className="w-64 p-4 shadow-xl">
          <p className="text-sm mb-3">Kliknij aby przejść do kontaktu:</p>
          <Button className="w-full" size="sm" onClick={openLink}>
            {settings.mode === "whatsapp" ? "WhatsApp" : "Przejdź"}
          </Button>
        </Card>
      )}

      <Button
        className="h-12 w-12 rounded-full shadow-lg"
        style={{ backgroundColor: settings.button_color }}
        onClick={() => setOpen(!open)}
      >
        {open ? <X className="h-6 w-6 text-white" /> : <MessageCircle className="h-6 w-6 text-white" />}
      </Button>
    </div>
  );
}
