import { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { ArrowLeft, Plus, Edit, Trash2 } from "lucide-react"

import { Sidebar } from "@/components/layout/Sidebar"
import { Header } from "@/components/layout/Header"
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb"
import DataTable from "@/components/ui/data-table"
import { Button } from "@/components/ui/button"
import { SubmitButton } from "@/components/ui/submit-button"
import { Spinner } from "@/components/ui/spinner"
import { Input } from "@/components/ui/input"
import { SearchField } from "@/components/ui/search-field"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"

import { useAuth } from "../../services/AuthProvider"
import {
  getEmployeesList,
  createEmployee,
  updateEmployee,
  deleteEmployee,
} from "../../services/api"

// Every module the permission table covers. A module missing here can never
// be granted to an employee: the row simply is not rendered.
const ALL_MODULES = [
  { key: "sales",          label: "Sales" },
  { key: "purchases",      label: "Purchases" },
  { key: "inventory",      label: "Inventory" },
  { key: "products",       label: "Products" },
  { key: "customers",      label: "Customers" },
  { key: "suppliers",      label: "Suppliers" },
  // The People screen (customers, suppliers, lenders, borrowers as one
  // person). core/access_config.py has had it since the People module; without
  // this row no admin could grant it, so people.delete stayed off for everyone.
  { key: "people",         label: "People" },
  { key: "locations",      label: "Locations" },
  { key: "expenses",       label: "Expenses" },
  { key: "projects",       label: "Projects" },
  { key: "quotations",     label: "Purchase Quotations" },
  { key: "returned_items", label: "Returned Items" },
  { key: "backlog_entries", label: "Backlog" },
  { key: "accounting",     label: "Accounting" },
  { key: "targets",        label: "Targets" },
  // Jobs, worker rates and service invoices (Services plan, Phase I).
  { key: "services",       label: "Services" },
  // The Business settings page (details, invoice look, terms): there is
  // nothing to create or delete there, so only view and edit can be ticked.
  { key: "business_settings", label: "Business settings", actions: ["view", "edit"] },
] as { key: string; label: string; actions?: readonly string[] }[]

const cols = [
  { key: "id", label: "ID" },
  { key: "name", label: "Name" },
  { key: "email", label: "Email" },
  {
    key: "modules",
    label: "Modules with access",
    render: (value, row) => (
      // One line, never wrapped: the row is 35px, and wrapped pills squeezed
      // and overlapped. Wider than the cell, the cell scrolls them (MarqueeCell).
      <div className="inline-flex flex-nowrap gap-1">
        {/* A data entry account has no modules: only the entry screens. */}
        {row.role === "backlog" ? (
          <Badge variant="outline" className="text-xs">Data entry · backlog screens only</Badge>
        ) : value.length === 0 ? (
          <span className="text-muted-foreground text-xs">No access</span>
        ) : (
          value.map(({ key, label }) => (
            <Badge key={key} variant="secondary" className="text-xs shrink-0 whitespace-nowrap">
              {label}
            </Badge>
          ))
        )}
      </div>
    ),
  },
]

const ACTIONS = ["view", "create", "edit", "delete"] as const
type Action = typeof ACTIONS[number]

/** The actions a module can be given (all four unless the module says less). */
const actionsOf = (moduleKey: string): readonly string[] =>
  ALL_MODULES.find((m) => m.key === moduleKey)?.actions ?? ACTIONS

const emptyPermissions = () =>
  Object.fromEntries(
    ALL_MODULES.map(({ key }) => [key, { view: false, create: false, edit: false, delete: false }])
  )

// What the account is for. A data entry account signs in straight to the
// backlog entry screens and can reach nothing else, so it takes no module
// permissions.
const ACCOUNT_TYPES = [
  { value: "employee", label: "Employee", hint: "Works in the modules ticked below." },
  { value: "backlog", label: "Data entry", hint: "Enters the shop's old books from photos. Sees only the backlog entry screens - no stock, prices or balances." },
]

interface EmployeeForm {
  role: string
  first_name: string
  last_name: string
  email: string
  password: string
  re_password: string
  permissions: Record<string, Record<Action, boolean>>
}

const defaultForm = (): EmployeeForm => ({
  role: "employee",
  first_name: "",
  last_name: "",
  email: "",
  password: "",
  re_password: "",
  permissions: emptyPermissions(),
})

const Employees = () => {
  const navigate = useNavigate()
  const { token, config, user } = useAuth()
  const businessId = localStorage.getItem("mp-business-id")

  const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
  const [employees, setEmployees] = useState([])
  // Distinct from isLoading above, which belongs to the dialog's submit.
  const [tableLoading, setTableLoading] = useState(true)
  const [selectedRows, setSelectedRows] = useState([])
  const [searchTerm, setSearchTerm] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  // The toolbar delete, separate again from the dialog submit above.
  const [deleting, setDeleting] = useState(false)

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState<EmployeeForm>(defaultForm())

  const toggleRowSelection = (id) => {
    setSelectedRows((prev) =>
      prev.includes(id) ? prev.filter((rowId) => rowId !== id) : [...prev, id]
    )
  }

  const employeesData = employees
    .filter((emp) => {
      const term = searchTerm.trim().toLowerCase()
      if (!term) return true
      const name = `${emp.user.first_name} ${emp.user.last_name}`.toLowerCase()
      return name.includes(term) || emp.user.email.toLowerCase().includes(term)
    })
    .map((emp) => {
      const permissions = emp.access?.permissions ?? {}
      return {
        id: emp.id,
        name: `${emp.user.first_name} ${emp.user.last_name}`,
        email: emp.user.email,
        role: emp.user.role,
        modules: ALL_MODULES.filter(({ key }) => permissions[key]?.view),
      }
    })

  // Guard: non-admins get bounced to dashboard
  useEffect(() => {
    if (user && user.role !== "admin") {
      navigate("/")
    }
  }, [config, navigate])

  // Fetch employees on mount
  useEffect(() => {
    if (!businessId) return
    fetchEmployees()
  }, [token, businessId])

  const fetchEmployees = async () => {
    try {
      const data = await getEmployeesList(token, businessId)
      if (data) {
        setEmployees(data)
      } else {
        toast.error("Failed to fetch employees.")
      }
    } catch (error) {
      console.log("Error fetching employees:", error)
      toast.error("Failed to fetch employees.")
    } finally {
      setTableLoading(false)
    }
  }

  const openCreateDialog = () => {
    setEditingId(null)
    setForm(defaultForm())
    setDialogOpen(true)
  }

  const openEditDialog = () => {
    if (selectedRows.length !== 1) return
    const emp = employees.find((item) => item.id === selectedRows[0])
    if (!emp) return

    setEditingId(emp.id)
    setForm({
      role: emp.user.role === "backlog" ? "backlog" : "employee",
      first_name: emp.user.first_name,
      last_name: emp.user.last_name,
      email: emp.user.email,
      re_password: "",
      password: "",
      permissions: {
        ...emptyPermissions(),
        ...emp.access.permissions,
      },
    })
    setDialogOpen(true)
  }

  const toggleAction = (moduleKey: string, action: Action) => {
    setForm((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [moduleKey]: {
          ...prev.permissions[moduleKey],
          [action]: !prev.permissions[moduleKey]?.[action],
        },
      },
    }))
  }

  const toggleAllActions = (moduleKey: string, value: boolean) => {
    const allowed = actionsOf(moduleKey)
    setForm((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [moduleKey]: Object.fromEntries(
          ACTIONS.map((a) => [a, value && allowed.includes(a)])
        ) as Record<Action, boolean>,
      },
    }))
  }

  const handleSubmit = async () => {
    setIsLoading(true)
    try {
      if (editingId) {
        const success = await updateEmployee(token, businessId, editingId, {access: {permissions: form.permissions}})
        if (success) {
          toast.success("Employee updated.")
          setDialogOpen(false)
          await fetchEmployees()
        } else {
          toast.error("Failed to update employee.")
        }
      } else {
        if (!form.email || !form.password || !form.first_name || !form.last_name) {
          toast.error("Please fill in all fields.")
          setIsLoading(false)
          return
        }

        const success = await createEmployee(token, businessId, {
          first_name: form.first_name,
          last_name: form.last_name,
          email: form.email,
          password: form.password,
          re_password: form.password,
          role: form.role,
          permissions: form.role === "backlog" ? {} : form.permissions,
        })

        if (success) {
          toast.success("Employee created.")
          setDialogOpen(false)
          await fetchEmployees()
        } else {
          toast.error("Failed to create employee.")
        }
      }
    } catch (error) {
      console.log("Error saving employee:", error)
      toast.error("Something went wrong.")
    } finally {
      setIsLoading(false)
    }
  }

  const handleDeletion = async () => {
    if (selectedRows.length <= 0) return

    setDeleting(true)
    try {
      const results = await Promise.all(
        selectedRows.map((id) => deleteEmployee(token, businessId, id))
      )

      if (results.every(Boolean)) {
        toast.success("Employees removed.")
        setEmployees((prev) => prev.filter((e) => !selectedRows.includes(e.id)))
        setSelectedRows([])
      } else {
        toast.error("Failed to remove employees.")
        await fetchEmployees()
      }
    } catch (error) {
      console.log("Error deleting employees:", error)
      toast.error("Failed to remove employees.")
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <Sidebar onCollapseChange={setSidebarCollapsed} />

      <div
        className={`${sidebarCollapsed ? "ml-16" : "ml-64"} transition-all duration-300 flex flex-col`}
      >
        <Header />

        <main className="flex-1 p-6 space-y-6">
          <div className="space-y-1">
            <DynamicBreadCrumb />

            <div className="flex items-center space-x-3">
              <ArrowLeft
                className="w-5 h-5 text-muted-foreground cursor-pointer hover:text-primary"
                onClick={() => navigate("/")}
              />
              <div>
                <h1 className="text-2xl font-semibold">Employees Overview</h1>
                <p className="text-sm text-muted-foreground">
                  Manage team members and their module permissions.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-4">
              <SearchField
                placeholder="Search Employees"
                value={searchTerm}
                onChange={setSearchTerm}
              />
            </div>

            <div className="flex items-center space-x-3">
              <Button
                variant="outline"
                size="sm"
                className="flex items-center space-x-2"
                onClick={openCreateDialog}
              >
                <Plus className="w-4 h-4" />
                <span>Add Employee</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex items-center space-x-2"
                disabled={selectedRows.length !== 1}
                onClick={openEditDialog}
              >
                <Edit className="w-4 h-4" />
                <span>View/Update</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex items-center space-x-2"
                disabled={deleting || selectedRows.length === 0}
                onClick={handleDeletion}
              >
                {deleting ? <Spinner size={16} /> : <Trash2 className="w-4 h-4" />}
                <span>Delete</span>
              </Button>
            </div>
          </div>

          {tableLoading || (employeesData && employeesData.length > 0) ? (
            <DataTable
              columns={cols}
              data={employeesData}
              loading={tableLoading}
              selectedRows={selectedRows}
              onRowClick={toggleRowSelection}
            />
          ) : null}
        </main>
      </div>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Employee Permissions" : "Add Employee"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-5 py-2">
            {!editingId && (
              <div className="space-y-1">
                <Label htmlFor="account_type">Account type</Label>
                <Select value={form.role} onValueChange={(value) => setForm((p) => ({ ...p, role: value }))}>
                  <SelectTrigger id="account_type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACCOUNT_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {ACCOUNT_TYPES.find((type) => type.value === form.role)?.hint}
                </p>
              </div>
            )}

            {/* User fields — shown only on create */}
            {!editingId && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label>First Name</Label>
                  <Input
                    value={form.first_name}
                    onChange={(e) => setForm((p) => ({ ...p, first_name: e.target.value }))}
                    placeholder="Ali"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Last Name</Label>
                  <Input
                    value={form.last_name}
                    onChange={(e) => setForm((p) => ({ ...p, last_name: e.target.value }))}
                    placeholder="Khan"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="ali@example.com"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Password</Label>
                  <Input
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                    placeholder="Min 8 characters"
                  />
                </div>
              </div>
            )}

            {/* Permissions table - not for a data entry account */}
            {form.role === "backlog" ? (
              <p className="text-sm text-muted-foreground">
                A data entry account has no module permissions. It works only on the backlog entry screens.
              </p>
            ) : (
            <div>
              <p className="text-sm font-medium mb-2">Module Permissions</p>
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted">
                    <tr>
                      <th className="text-left px-4 py-2 font-medium">Module</th>
                      {ACTIONS.map((a) => (
                        <th key={a} className="px-4 py-2 font-medium capitalize text-center">
                          {a}
                        </th>
                      ))}
                      <th className="px-4 py-2 font-medium text-center">All</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ALL_MODULES.map(({ key, label }) => {
                      const modPerms = form.permissions[key] ?? {}
                      const allowed = actionsOf(key)
                      const allOn = allowed.every((a) => modPerms[a])
                      return (
                        <tr key={key} className="border-t">
                          <td className="px-4 py-2 font-medium">{label}</td>
                          {ACTIONS.map((action) => !allowed.includes(action) ? (
                            <td key={action} className="px-4 py-2 text-center text-muted-foreground">—</td>
                          ) : (
                            <td key={action} className="px-4 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={!!modPerms[action]}
                                onChange={() => toggleAction(key, action)}
                                className="cursor-pointer w-4 h-4"
                              />
                            </td>
                          ))}
                          <td className="px-4 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={allOn}
                              onChange={() => toggleAllActions(key, !allOn)}
                              className="cursor-pointer w-4 h-4"
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <SubmitButton onClick={handleSubmit} pending={isLoading} pendingLabel="Saving…">
              {editingId ? "Save Changes" : "Create Employee"}
            </SubmitButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Employees
