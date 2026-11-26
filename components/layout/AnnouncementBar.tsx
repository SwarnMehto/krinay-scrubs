const announcements = [
  "Free shipping on orders above ₹1,599 after discounts across India",
  "For the warriors like you",
  "Comfort that powers every shift",
];

function AnnouncementItems({
  hidden = false,
}: {
  hidden?: boolean;
}) {
  return (
    <div
      className="flex shrink-0 items-center"
      aria-hidden={hidden}
    >
      {announcements.map((announcement, index) => (
        <div
          key={`${announcement}-${index}`}
          className="flex shrink-0 items-center"
        >
          <span className="px-8 text-xs font-semibold tracking-wide text-white sm:px-12 sm:text-[13px]">
            {announcement}
          </span>

          <span
            className="text-base text-white/70"
            aria-hidden="true"
          >
            ✦
          </span>
        </div>
      ))}
    </div>
  );
}

export default function AnnouncementBar() {
  return (
    <div className="relative h-9 w-full overflow-hidden bg-[#922424]">
      <div className="announcement-marquee flex h-full w-max items-center whitespace-nowrap">
        <AnnouncementItems />
        <AnnouncementItems hidden />
      </div>

      <style>{`
        @keyframes announcement-scroll {
          from {
            transform: translate3d(0, 0, 0);
          }

          to {
            transform: translate3d(-50%, 0, 0);
          }
        }

        .announcement-marquee {
          animation: announcement-scroll 22s linear infinite;
          will-change: transform;
        }

        .announcement-marquee:hover {
          animation-play-state: paused;
        }

        @media (max-width: 640px) {
          .announcement-marquee {
            animation-duration: 17s;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .announcement-marquee {
            animation-play-state: paused;
          }
        }
      `}</style>
    </div>
  );
}