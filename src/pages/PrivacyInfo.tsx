export function CookiesInfo() {
  const details = import.meta.env.VITE_PUBLIC_COOKIE_DETAILS?.trim();
  return (
    <article className="container max-w-2xl space-y-4 py-12">
      <h1 className="text-2xl font-semibold">Polityka cookies</h1>
      <h2 className="text-lg font-semibold">Działanie aplikacji</h2>
      <ul className="list-disc space-y-2 pl-5 [overflow-wrap:anywhere]">
        <li>
          Plik cookie <code>sidebar:state</code> zapamiętuje rozwinięcie menu przez 7 dni.
        </li>
        <li>
          <code>sb-…-auth-token</code> utrzymuje sesję logowania w pamięci lokalnej do wylogowania lub wygaśnięcia
          sesji.
        </li>
        <li>
          <code>announcement-dismissed</code> ukrywa zamknięty komunikat do zamknięcia karty.
        </li>
      </ul>
      <p>Poniższe wpisy pozostają w pamięci lokalnej do zmiany ustawienia lub usunięcia danych witryny:</p>
      <ul className="list-disc space-y-2 pl-5 [overflow-wrap:anywhere]">
        <li>
          <code>cookie-consent</code> — wybór zgód.
        </li>
        <li>
          <code>predikta.age_gate.draws</code> — potwierdzenie pełnoletności.
        </li>
        <li>
          <code>theme</code> i <code>admincore:sidebar:activeArea</code> — motyw i ostatni obszar panelu.
        </li>
        <li>
          <code>draws:limit:…</code>, <code>draws:seen:…</code> i <code>draws:lab:…</code> — limit wydatków, przeczytane
          wyniki i ustawienia laboratorium.
        </li>
      </ul>
      <h2 className="text-lg font-semibold">Opcjonalne cele i dostawcy</h2>
      <p>
        Po zgodzie na analitykę liczymy odsłony i kliknięcia. Identyfikator session_id pozostaje w pamięci karty do jej
        zamknięcia lub wycofania zgody. Jeśli administrator włączył Google Tag Manager, może on uruchomić narzędzia
        pomiarowe Google.
      </p>
      <p>
        Marketing pozwala wyświetlić reklamy, w tym Google AdSense. Personalizacja pozwala dopasować treść i włączyć
        czat. Możesz wycofać zgody przez „Ustawienia cookies” w stopce. Zapisane wcześniej pliki dostawców możesz usunąć
        w ustawieniach przeglądarki.
      </p>
      {details && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{details}</p>}
    </article>
  );
}

export function ResponsibleUse() {
  return (
    <article className="container max-w-2xl space-y-4 py-12">
      <h1 className="text-2xl font-semibold">Odpowiedzialna gra</h1>
      <p>
        Gry liczbowe są przeznaczone dla osób pełnoletnich. Grożą utratą pieniędzy i uzależnieniem. Wyniki historyczne
        nie pozwalają przewidzieć kolejnego losowania.
      </p>
      <p>
        Ustal limit wydatków i czasu. Nie próbuj odzyskać strat przez kolejne gry. Jeśli trudno Ci przerwać, porozmawiaj
        z bliską osobą lub skontaktuj się z poradnią leczenia uzależnień.{" "}
        <a className="underline" href="https://www.uzaleznieniabehawioralne.pl/" rel="noreferrer">
          Pomoc w przypadku uzależnień behawioralnych
        </a>
      </p>
      <h2 className="text-xl font-semibold">Znaki towarowe</h2>
      <p>
        Predikta nie jest powiązana z Totalizatorem Sportowym Sp. z o.o. ani innymi operatorami gier. Nazwy gier służą
        wyłącznie do identyfikacji prezentowanych danych.
      </p>
    </article>
  );
}
