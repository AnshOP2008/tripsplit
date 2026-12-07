import { cn } from "cn"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("ts-shimmer rounded-[8px] bg-muted", className)}
      {...props}
    />
  )
}

export { Skeleton }
