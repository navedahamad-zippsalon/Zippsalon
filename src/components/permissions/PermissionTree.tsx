import { useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Search } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { RolePermissionTreeNode } from '@/services/rbac.service'

interface PermissionTreeProps {
  nodes: RolePermissionTreeNode[]
  selected: string[]
  onChange: (permissions: string[]) => void
  disabled?: boolean
}

function descendants(node: RolePermissionTreeNode): string[] {
  return [node.action, ...(node.children || []).flatMap(descendants)]
}

function childActions(node: RolePermissionTreeNode): string[] {
  return (node.children || []).flatMap(descendants)
}

function matches(node: RolePermissionTreeNode, search: string): boolean {
  if (!search) return true
  return node.label.toLowerCase().includes(search) ||
    node.action.toLowerCase().includes(search) ||
    (node.children || []).some((child) => matches(child, search))
}

function TreeCheckbox({ checked, indeterminate, onCheckedChange, disabled }: {
  checked: boolean
  indeterminate: boolean
  onCheckedChange: () => void
  disabled?: boolean
}) {
  return (
    <Checkbox
      checked={indeterminate ? 'indeterminate' : checked}
      disabled={disabled}
      onCheckedChange={onCheckedChange}
      aria-checked={indeterminate ? 'mixed' : checked}
    />
  )
}

export function PermissionTree({ nodes, selected, onChange, disabled = false }: PermissionTreeProps) {
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const normalizedSearch = search.trim().toLowerCase()
  const visibleNodes = useMemo(
    () => nodes.filter((node) => matches(node, normalizedSearch)),
    [nodes, normalizedSearch],
  )
  const allActions = useMemo(() => [...new Set(nodes.flatMap(descendants).filter(Boolean))], [nodes])

  const updateNode = (node: RolePermissionTreeNode) => {
    const next = new Set(selectedSet)
    // A normal menu/action click changes only that permission. Bulk changes are
    // intentionally limited to the explicit Select all / Clear controls.
    if (next.has(node.action)) next.delete(node.action)
    else next.add(node.action)
    onChange([...next])
  }

  const renderNode = (node: RolePermissionTreeNode, depth = 0): ReactNode => {
    if (!matches(node, normalizedSearch)) return null
    const hasChildren = Boolean(node.children?.length)
    // A menu's visual state represents its children. Toggling it still changes
    // only its own permission, so no click can silently change sibling actions.
    const actions = hasChildren ? childActions(node) : [node.action]
    const selectedCount = actions.filter((action) => selectedSet.has(action)).length
    const allSelected = actions.length > 0 && selectedCount === actions.length
    const partiallySelected = selectedCount > 0 && !allSelected
    const isExpanded = expanded.has(node.id) || Boolean(normalizedSearch)
    return (
      <div key={node.id} className={cn('border-b border-border/60 last:border-0', depth > 0 && 'ml-5')}>
        <div className="flex items-center gap-2 py-2">
          {hasChildren ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setExpanded((current) => {
                const next = new Set(current)
                if (next.has(node.id)) next.delete(node.id); else next.add(node.id)
                return next
              })}
              aria-label={isExpanded ? `Collapse ${node.label}` : `Expand ${node.label}`}
            >
              {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </Button>
          ) : <span className="w-7" />}
          <TreeCheckbox
            checked={allSelected}
            indeterminate={partiallySelected}
            disabled={disabled}
            onCheckedChange={() => updateNode(node)}
          />
          <span className="font-medium">{node.label}</span>
          <span className="ml-auto text-xs text-muted-foreground">{selectedCount} / {actions.length}</span>
        </div>
        {isExpanded && hasChildren && (
          <div className="pb-1">{node.children?.map((child) => renderNode(child, depth + 1))}</div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search pages / menus..." className="pl-8" />
        </div>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChange(allActions)}>Select all</Button>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChange([])}>Clear</Button>
      </div>
      <div className="rounded-md border p-3">
        <div className="mb-2 text-xs text-muted-foreground">
          {allActions.length} available permissions · {selected.filter((permission) => allActions.includes(permission)).length} selected
        </div>
        {visibleNodes.length ? visibleNodes.map((node) => renderNode(node)) : (
          <p className="py-6 text-center text-sm text-muted-foreground">No permissions match this search.</p>
        )}
      </div>
    </div>
  )
}
