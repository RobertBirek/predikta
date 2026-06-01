import { useLocation } from "react-router-dom";
import { useEffect } from "react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="text-center max-w-md space-y-4">
        <h1 className="text-4xl font-semibold tracking-tight text-foreground">404</h1>
        <p className="text-muted-foreground">Nie znaleziono strony, której szukasz.</p>
        <a href="/" className="text-primary underline hover:text-primary/90">
          Wróć na stronę główną
        </a>
      </div>
    </div>
  );
};

export default NotFound;
