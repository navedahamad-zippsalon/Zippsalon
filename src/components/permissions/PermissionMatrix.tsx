import { useMemo } from 'react'
import type { Permission } from '@/services/rbac.service'

interface PermissionMatrixProps {
  permissions: Permission[]
  selectedIds: string[]
  onChange: (permissionIds: string[]) => void
  disabled?: boolean
}

export function PermissionMatrix({ permissions, selectedIds, onChange, disabled = false }: PermissionMatrixProps) {
  const groups = useMemo(() => {
    const grouped = new Map<string, Permission[]>()
    for (const permission of permissions) {
      const separator = permission.action.lastIndexOf('.')
      const module = separator > 0 ? permission.action.slice(0, separator) : 'Other'
      grouped.set(module, [...(grouped.get(module) || []), permission])
    }
    return [...grouped.entries()].sort(([left], [right]) => left.localeCompare(right))
  }, [permissions])
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])

  const togglePermissions = (items: Permission[], shouldSelect: boolean) => {
    const next = new Set(selected)
    for (const item of items) {
      if (shouldSelect) next.add(item.id)
      else next.delete(item.id)
    }
    onChange([...next])
  }

  if (permissions.length === 0) {
    return <p className="text-sm text-muted-foreground">No permissions are available.</p>
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="text-sm text-primary hover:underline disabled:opacity-50" disabled={disabled} onClick={() => togglePermissions(permissions, true)}>Select all</button>
        <button type="button" className="text-sm text-primary hover:underline disabled:opacity-50" disabled={disabled} onClick={() => togglePermissions(permissions, false)}>Clear all</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {groups.map(([module, items]) => {
          const checkedCount = items.filter((item) => selected.has(item.id)).length
          return (
            <fieldset key={module} className="min-w-0 rounded-lg border p-3">
              <legend className="px-1 text-sm font-semibold capitalize">{module.replace(/[._-]/g, ' ')}</legend>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">{checkedCount} / {items.length} selected</span>
                <button
                  type="button"
                  className="text-xs text-primary hover:underline disabled:opacity-50"
                  disabled={disabled}
                  onClick={() => togglePermissions(items, checkedCount !== items.length)}
                >
                  {checkedCount === items.length ? 'Clear module' : 'Select module'}
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {items.map((permission) => (
                  <label key={permission.id} className="flex min-w-0 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={selected.has(permission.id)}
                      disabled={disabled}
                      onChange={() => togglePermissions([permission], !selected.has(permission.id))}
                    />
                    <span className="truncate">{permission.action.split('.').pop()?.replace(/[-_]/g, ' ') || permission.action}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )
        })}
      </div>
    </div>
  )
}
