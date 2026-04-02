export default function AdminPlaceholderPage({ title }: { title: string }) {
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold text-foreground">{title}</h1>
      <p className="text-muted-foreground">Ta sekcja zostanie zbudowana w etapie 2.</p>
    </div>
  );
}
