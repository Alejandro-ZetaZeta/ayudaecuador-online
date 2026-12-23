"use client"

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { MenuIcon, XIcon } from "lucide-react";

// Opening the menu lands focus on the current page's link through
// `initialFocus`; a pick becomes the current page and closes the drawer.
function NavigationDrawer({
  open,
  onOpenChange,
  title = "Navigation",
  openLabel = "Open navigation",
  closeLabel = "Close navigation",
  showTrigger = true,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  openLabel?: string;
  closeLabel?: string;
  showTrigger?: boolean;
  children: (currentLink: React.RefObject<HTMLButtonElement | null>) => React.ReactNode;
}) {
  const currentLink = React.useRef<HTMLButtonElement>(null);

  return (
    <Drawer open={open} onOpenChange={onOpenChange} swipeDirection="left">
      {showTrigger && <DrawerTrigger render={<Button variant="outline" size="icon" />}>
        <MenuIcon
        />
        <span className="sr-only">{openLabel}</span>
      </DrawerTrigger>}
      <DrawerContent initialFocus={currentLink}>
        <DrawerHeader className="flex-row items-center justify-between">
          <DrawerTitle>{title}</DrawerTitle>
          <DrawerClose render={<Button variant="ghost" size="icon-lg" />}>
            <XIcon
            />
            <span className="sr-only">{closeLabel}</span>
          </DrawerClose>
        </DrawerHeader>
        <nav aria-label={title} className="flex-1 overflow-y-auto px-4 py-4">
          {children(currentLink)}
        </nav>
      </DrawerContent>
    </Drawer>
  );
}

export { NavigationDrawer };
