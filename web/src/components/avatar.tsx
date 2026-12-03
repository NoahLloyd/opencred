import { getInitials } from "@/lib/subjects";

interface AvatarProps {
  src: string | null;
  name: string;
  size?: 28 | 40 | 48;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps["size"]>, string> = {
  28: "h-7 w-7 text-[11px]",
  40: "h-10 w-10 text-[13px]",
  48: "h-12 w-12 text-[15px]",
};

export function Avatar({ src, name, size = 28, className = "" }: AvatarProps) {
  const sizeClass = SIZE_CLASSES[size];

  if (!src) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#16161C] font-medium text-[#A1A1AF] ring-1 ring-white/10 select-none ${sizeClass} ${className}`}
        aria-hidden="true"
      >
        {getInitials(name)}
      </span>
    );
  }

  return (
    // Native img for local static portraits under /public/avatars
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={name}
      width={size}
      height={size}
      className={`shrink-0 rounded-full object-cover object-top ring-1 ring-white/10 ${sizeClass} ${className}`}
    />
  );
}
