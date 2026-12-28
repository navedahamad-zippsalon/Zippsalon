import * as React from "react"
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "lucide-react"
import { DayPicker, getDefaultClassNames } from "react-day-picker"

import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  components,
  ...props
}: React.ComponentProps<typeof DayPicker>) {
  const defaultClassNames = getDefaultClassNames()

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn(
        "bg-card p-4 rounded-xl shadow-2xl border border-border/50",
        className
      )}
      captionLayout={captionLayout}
      classNames={{
        root: cn("w-fit", defaultClassNames.root),
        months: cn(
          "relative flex flex-col gap-4 md:flex-row",
          defaultClassNames.months
        ),
        month: cn("flex w-full flex-col gap-4", defaultClassNames.month),
        nav: cn(
          "absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1 z-20 h-9",
          defaultClassNames.nav
        ),
        button_previous: cn(
          buttonVariants({ variant: "outline", size: "icon" }),
          "h-7 w-7 bg-background/50 hover:bg-primary hover:text-primary-foreground transition-all",
          defaultClassNames.button_previous
        ),
        button_next: cn(
          buttonVariants({ variant: "outline", size: "icon" }),
          "h-7 w-7 bg-background/50 hover:bg-primary hover:text-primary-foreground transition-all",
          defaultClassNames.button_next
        ),
        month_caption: cn(
          "flex h-9 w-full items-center justify-center px-8",
          defaultClassNames.month_caption
        ),
        dropdowns: cn(
          "flex items-center justify-center gap-1 text-sm font-semibold",
          defaultClassNames.dropdowns
        ),
        dropdown_root: cn(
          "relative inline-flex items-center h-8 rounded-md border border-input bg-background/50 px-2 pr-6 hover:bg-accent transition-colors after:content-[''] after:absolute after:right-2 after:top-1/2 after:-translate-y-1/2 after:w-0 after:h-0 after:border-l-[4px] after:border-l-transparent after:border-r-[4px] after:border-r-transparent after:border-t-[4px] after:border-t-muted-foreground",
          defaultClassNames.dropdown_root
        ),
        dropdown: cn(
          "absolute inset-0 z-10 w-full opacity-0 cursor-pointer",
          defaultClassNames.dropdown
        ),
        caption_label: cn(
          "select-none font-bold text-sm tracking-tight text-foreground/90 whitespace-nowrap",
          defaultClassNames.caption_label
        ),
        weekdays: cn("flex h-8", defaultClassNames.weekdays),
        weekday: cn(
          "text-muted-foreground flex-1 select-none text-[0.7rem] font-bold uppercase tracking-widest flex items-center justify-center",
          defaultClassNames.weekday
        ),
        week: cn("flex w-full mt-1", defaultClassNames.week),
        day: cn(
          "relative p-0 flex items-center justify-center h-9 w-9 text-sm focus-within:relative focus-within:z-20",
          defaultClassNames.day
        ),
        day_button: cn(
          buttonVariants({ variant: "ghost" }),
          "h-9 w-9 p-0 font-normal transition-all duration-200 rounded-lg hover:bg-primary/20 hover:text-primary hover:scale-110 aria-selected:opacity-100",
          defaultClassNames.day_button
        ),
        selected: cn(
          "bg-primary text-primary-foreground font-bold hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground shadow-lg rounded-lg",
          defaultClassNames.selected
        ),
        today: cn(
          "bg-accent text-accent-foreground border border-primary/20 rounded-lg",
          defaultClassNames.today
        ),
        outside: cn(
          "text-muted-foreground/30 aria-selected:bg-accent/50 aria-selected:text-muted-foreground/30",
          defaultClassNames.outside
        ),
        disabled: cn(
          "text-muted-foreground/20 opacity-30 cursor-not-allowed",
          defaultClassNames.disabled
        ),
        hidden: cn("invisible", defaultClassNames.hidden),
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation }) => {
          if (orientation === "left") {
            return <ChevronLeftIcon className="size-4" />
          }
          if (orientation === "right") {
            return <ChevronRightIcon className="size-4" />
          }
          return <ChevronDownIcon className="size-4" />
        },
        ...components,
      }}
      {...props}
    />
  )
}

export { Calendar }
