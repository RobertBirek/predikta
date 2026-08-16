import { useState, useEffect } from "react";
import { fetchAnnouncementBar } from "@/features/announcement-bar/api";
import { X } from "lucide-react";

export default function AnnouncementBar() {
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [data, setData] = useState<{
    text: string;
    link_url: string;
    link_text: string;
    background_color: string;
    text_color: string;
  } | null>(null);

  useEffect(() => {
    const stored = sessionStorage.getItem("announcement-dismissed");
    if (stored) {
      setDismissed(true);
      return;
    }

    fetchAnnouncementBar()
      .then((s) => {
        if (!s.enabled || !s.text) return;
        setData({
          text: s.text,
          link_url: s.link_url ?? "",
          link_text: s.link_text ?? "",
          background_color: s.background_color ?? "",
          text_color: s.text_color ?? "",
        });
        setVisible(true);
      })
      .catch(() => {});
  }, []);

  const dismiss = () => {
    setVisible(false);
    sessionStorage.setItem("announcement-dismissed", "true");
  };

  if (!visible || dismissed || !data) return null;

  return (
    <div
      className="relative flex items-center justify-center px-4 py-2 text-sm"
      style={{ backgroundColor: data.background_color, color: data.text_color }}
    >
      <span>{data.text}</span>
      {data.link_url && (
        <a href={data.link_url} className="ml-2 underline font-medium hover:opacity-80">
          {data.link_text}
        </a>
      )}
      <button
        type="button"
        className="absolute right-2 p-1 opacity-70 hover:opacity-100"
        onClick={dismiss}
        aria-label="Zamknij"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
