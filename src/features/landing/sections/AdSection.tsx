import AdBanner from "@/components/AdBanner";

export default function AdSection({ content }: { content: Record<string, unknown>; className?: string }) {
  const code = (typeof content.placementCode === "string" && content.placementCode) || "landing_section_ad";
  return <AdBanner code={code} />;
}
