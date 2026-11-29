type HeroModelUnderlineProps = {
  aspectRatio: number;
  visibleWidth?: number;
  horizontalOffset?: number;
};

export default function HeroModelUnderline({
  aspectRatio,
  visibleWidth = 1,
  horizontalOffset = 0,
}: HeroModelUnderlineProps) {
  // The cutout's opaque bounds can be narrower and off-centre within the image.
  const widthAtHeight = aspectRatio * visibleWidth;
  const offset = Math.abs(horizontalOffset);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute bottom-0 h-1 -translate-x-1/2 rounded-full bg-[#922424]/60"
      style={{
        width: `calc(min(${visibleWidth * 100}cqw, ${widthAtHeight * 100}cqh - ${widthAtHeight * 12}px) + 40px)`,
        left: `calc(50% ${horizontalOffset < 0 ? "-" : "+"} min(${offset * 100}cqw, ${offset * aspectRatio * 100}cqh - ${offset * aspectRatio * 12}px))`,
      }}
    />
  );
}
