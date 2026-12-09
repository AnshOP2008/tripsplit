"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme()
  const toasterTheme = theme === "light" || theme === "dark" ? theme : "system"

  return (
    <Sonner
      theme={toasterTheme}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--foreground)",
          "--normal-text": "var(--background)",
          "--normal-border": "var(--foreground)",
          "--border-radius": "10px",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast !font-sans !shadow-[3px_3px_0_var(--ink)] dark:!shadow-none",
          description: "!text-[color-mix(in_oklab,var(--background)_75%,transparent)]",
          actionButton: "!bg-primary !text-primary-foreground !font-semibold !rounded-[6px]",
          cancelButton: "!bg-transparent !text-[var(--background)]",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
