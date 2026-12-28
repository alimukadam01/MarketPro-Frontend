import { Link } from "react-router-dom";
import { Settings } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { GlobalSearch } from "@/components/search/GlobalSearch";
import { useAuth } from '../../../services/AuthProvider'

export function Header() {

  const { user, businessName } = useAuth()
  // Business settings is the owner's alone; an employee sees only the name.
  const canOpenSettings = user?.role === "admin"

  return (
    <header className="bg-card border-b border-border p-4">
      {/* Three columns, the outer two equal, so the search sits at the true
          centre of the header whatever the user's name takes up. */}
      <div className="grid grid-cols-[1fr_minmax(0,36rem)_1fr] items-center gap-4">
        {/* The business being worked in, and its settings. */}
        {/* One pill, border only: the name, then (owner only) the gear. */}
        <div className={`flex min-w-0 max-w-full items-center gap-1 justify-self-start rounded-full border border-border pl-4 ${canOpenSettings ? "py-1 pr-1.5" : "py-1.5 pr-4"}`}>
          <span className="truncate text-sm font-semibold" title={businessName}>{businessName}</span>
          {canOpenSettings ? (
            <Link
              to="/settings/business"
              className="shrink-0 rounded-full p-1.5 text-muted-foreground hover:text-foreground"
              title="Business settings"
              aria-label="Business settings"
            >
              <Settings className="h-4 w-4" />
            </Link>
          ) : null}
        </div>

        {/* Search everything: see components/search/GlobalSearch. */}
        <div className="w-full">
          <GlobalSearch />
        </div>

        <div className="flex items-center justify-self-end space-x-4">
          <div className="flex items-center space-x-2">
            <Avatar>
              <AvatarFallback>{user && `${user.first_name[0]} ${user.last_name[0]}`}</AvatarFallback>
            </Avatar>
            <span className="font-medium">{user && `${user.first_name} ${user.last_name}`}</span>
          </div>
        </div>
      </div>
    </header >
  );
}
