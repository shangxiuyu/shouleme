export default function RecommendCard({
  data,
}: {
  data: { dish: string; kcal_estimate?: number; tags?: string[]; reason?: string };
}) {
  return (
    <div className="rec">
      {data.tags && data.tags.length > 0 && <span className="tag">✓ {data.tags.join(" · ")}</span>}
      <div className="dish">
        {data.dish}
        {data.kcal_estimate != null && <em> ≈ {data.kcal_estimate} 卡</em>}
      </div>
      {data.reason && <div className="why">{data.reason}</div>}
    </div>
  );
}
