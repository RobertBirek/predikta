import { useLocation, Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const NotFound = () => {
  const location = useLocation();
  const [pageData, setPageData] = useState<{
    headline: string;
    description: string;
    button_text: string;
    button_link: string;
    background_color: string;
  } | null>(null);

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
    void (async () => {
      const { data } = await supabase.from("error_pages").select("*").eq("error_code", "404").single();
      if (data) {
        setPageData({
          headline: data.headline ?? "",
          description: data.description ?? "",
          button_text: data.button_text ?? "",
          button_link: data.button_link ?? "",
          background_color: data.background_color ?? "",
        });
      }
    })();
  }, [location.pathname]);

  const bg = pageData?.background_color || "#0f172a";

  return (
    <div className="flex min-h-screen items-center justify-center px-4" style={{ backgroundColor: bg }}>
      <div className="text-center max-w-md space-y-4">
        <h1 className="text-4xl font-semibold tracking-tight text-white">404</h1>
        <p className="text-white/70">{pageData?.description || "Nie znaleziono strony, której szukasz."}</p>
        <Link
          to={pageData?.button_link || "/"}
          className="inline-block rounded-lg bg-white/10 px-6 py-2 text-sm font-medium text-white hover:bg-white/20 transition-colors"
        >
          {pageData?.button_text || "Strona główna"}
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
