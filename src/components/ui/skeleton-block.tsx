export const SkeletonBlock = ({
  className = '',
}: {
  className?: string;
}) => <div className={`animate-pulse rounded-[14px] bg-[rgba(255,255,255,0.06)] ${className}`} />;
