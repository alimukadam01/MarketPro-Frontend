import { ToastContainer } from "react-toastify";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from '../services/AuthProvider'
import ProtectedRoute from './components/ProtectedRoute'
import Index from "./pages/Index";
import PhoneDashboard from "./pages/phone/PhoneDashboard";
import PhoneUpload from "./pages/phone/PhoneUpload";
import { PhoneOr } from "./components/phone/PhoneOr";
import Employees from "./pages/Employees";
import BusinessSettings from "./pages/BusinessSettings";

import Sales from "./pages/Sales";
import CreateSalesInvoice from "./pages/CreateSalesInvoice";
import UpdateSalesInvoice from "./pages/UpdateSalesInvoice";

import Purchases from "./pages/Purchases";
import CreatePurchaseInvoice from "./pages/CreatePurchaseInvoice";
import UpdatePurchaseInvoice from "./pages/UpdatePurchaseInvoice";

import Products from "./pages/Products";
import CreateProduct from "./pages/CreateProduct";
import UpdateProduct from "./pages/UpdateProduct";
import JobForm from "./pages/JobForm";
import ServiceInvoices from "./pages/ServiceInvoices";
import ServicePurchaseInvoiceForm from "./pages/ServicePurchaseInvoiceForm";

import InventoryOverview from "./pages/InventoryOverview";
import CreateInventoryItem from "./pages/CreateInventoryItem";
import UpdateInventoryItem from "./pages/UpdateInventoryItem";

// People replaced the separate Customers and Suppliers screens (register S2).
import People from "./pages/People";
import Person from "./pages/Person";
import CreatePerson from "./pages/CreatePerson";

import Login from "./pages/Login";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Register from "./pages/Register";
import NotFound from "./pages/NotFound";
import Locations from "./pages/Locations";
import ReturnedItems from "./pages/ReturnedItems";
import Transfers from "./pages/Transfers";
import CreateTransfer from "./pages/CreateTransfer";
import CreateReturnedItem from "./pages/CreateReturnedItem";
import UpdateReturnedItem from "./pages/UpdateReturnedItem";
import Expenses from "./pages/Expenses";
import CreateExpense from "./pages/CreateExpense";
import UpdateExpense from "./pages/UpdateExpense";
import Projects from "./pages/Projects";
import CreateProject from "./pages/CreateProject";
import PurchaseQuotations from "./pages/PurchaseQuotations";
import CreatePurchaseQuotation from "./pages/CreatePurchaseQuotation";
import UpdatePurchaseQuotation from "./pages/UpdatePurchaseQuotation";
import ViewProject from "./pages/ViewProject";
import CreateProjectTask from "./pages/CreateProjectTask";
import UpdateProjectTask from "./pages/UpdateProjectTask";
import Backlog from "./pages/Backlog";
import BacklogWorkQueue from "./pages/backlog/BacklogWorkQueue";
import { BacklogReviewRoute, BacklogWorkRoute } from "./pages/backlog/BacklogEntryPage";
import BacklogUpload from "./pages/backlog/BacklogUpload";
import BacklogGlossary from "./pages/backlog/BacklogGlossary";
import Accounting from "./pages/Accounting";
import CreateTransaction from "./pages/CreateTransaction";
import UpdateTransaction from "./pages/UpdateTransaction";
import BookOfBusiness from "./pages/BookOfBusiness";
import Ledgers from "./pages/Ledgers";
import MoneyAccounts from "./pages/MoneyAccounts";
import Cheques from "./pages/Cheques";
import Targets from "./pages/Targets";
import CreateTarget from "./pages/CreateTarget";
import UpdateTarget from "./pages/UpdateTarget";
import CreateManualDataPoint from "./pages/CreateManualDataPoint";

const queryClient = new QueryClient();

const App = () => {
  
  return (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner duration={3000} closeButton={true}/>
      <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Dashboard — token-only guard, no module check */}
          {/* A phone opens these two pages and no others (ProtectedRoute's phone). */}
          <Route path="/" element={<ProtectedRoute phone><PhoneOr phone={<PhoneDashboard />}><Index /></PhoneOr></ProtectedRoute>} />

          {/* Sales */}
          <Route path="/sales" element={<ProtectedRoute module="sales"><Sales /></ProtectedRoute>} />
          <Route path="/sales/create-invoice" element={<ProtectedRoute module="sales" action="create"><CreateSalesInvoice /></ProtectedRoute>} />
          <Route path="/sales/update-invoice" element={<ProtectedRoute module="sales" action="edit"><UpdateSalesInvoice /></ProtectedRoute>} />

          {/* Purchases */}
          <Route path="/purchases" element={<ProtectedRoute module="purchases"><Purchases /></ProtectedRoute>} />
          <Route path="/purchases/create-invoice" element={<ProtectedRoute module="purchases" action="create"><CreatePurchaseInvoice /></ProtectedRoute>} />
          <Route path="/purchases/update-invoice" element={<ProtectedRoute module="purchases" action="edit"><UpdatePurchaseInvoice /></ProtectedRoute>} />

          {/* Inventory */}
          <Route path="/inventory" element={<ProtectedRoute module="inventory"><InventoryOverview /></ProtectedRoute>} />
          <Route path="/inventory/create-item" element={<ProtectedRoute module="inventory" action="create"><CreateInventoryItem /></ProtectedRoute>} />
          <Route path="/inventory/update-item" element={<ProtectedRoute module="inventory" action="edit"><UpdateInventoryItem /></ProtectedRoute>} />
          <Route path="/inventory/transfers" element={<ProtectedRoute module="inventory"><Transfers /></ProtectedRoute>} />
          <Route path="/inventory/transfers/create-transfer" element={<ProtectedRoute module="inventory" action="create"><CreateTransfer /></ProtectedRoute>} />

          {/* Products */}
          <Route path="/products" element={<ProtectedRoute module="products"><Products /></ProtectedRoute>} />
          <Route path="/products/create-product" element={<ProtectedRoute module="products" action="create"><CreateProduct /></ProtectedRoute>} />
          <Route path="/products/update-product" element={<ProtectedRoute module="products" action="edit"><UpdateProduct /></ProtectedRoute>} />
          {/* Jobs live on Products & Services, under the services permission. */}
          <Route path="/products/create-job" element={<ProtectedRoute module="services" action="create"><JobForm /></ProtectedRoute>} />
          <Route path="/products/update-job" element={<ProtectedRoute module="services" action="edit"><JobForm /></ProtectedRoute>} />

          {/* Services: the service invoices workers send (Services plan, Phase I). */}
          <Route path="/services" element={<ProtectedRoute module="services"><ServiceInvoices /></ProtectedRoute>} />
          <Route path="/services/create-invoice" element={<ProtectedRoute module="services" action="create"><ServicePurchaseInvoiceForm /></ProtectedRoute>} />
          <Route path="/services/update-invoice" element={<ProtectedRoute module="services" action="edit"><ServicePurchaseInvoiceForm /></ProtectedRoute>} />

          {/* People: one record per person; customer and supplier are roles.
              The old /customers and /suppliers routes are gone, with no
              redirects (register Q3). */}
          <Route path="/people" element={<ProtectedRoute module="people"><People /></ProtectedRoute>} />
          <Route path="/people/create-person" element={<ProtectedRoute module="people" action="create"><CreatePerson /></ProtectedRoute>} />
          <Route path="/people/view-person" element={<ProtectedRoute module="people"><Person /></ProtectedRoute>} />

          {/* Locations */}
          <Route path="/locations" element={<ProtectedRoute module="locations"><Locations /></ProtectedRoute>} />

          {/* Expenses */}
          <Route path="/expenses" element={<ProtectedRoute module="expenses"><Expenses /></ProtectedRoute>} />
          <Route path="/expenses/create-expense" element={<ProtectedRoute module="expenses" action="create"><CreateExpense /></ProtectedRoute>} />
          <Route path="/expenses/update-expense" element={<ProtectedRoute module="expenses" action="edit"><UpdateExpense /></ProtectedRoute>} />

          {/* Purchase Quotations */}
          <Route path="/purchase-quotations" element={<ProtectedRoute module="quotations"><PurchaseQuotations /></ProtectedRoute>} />
          <Route path="/purchase-quotations/create-purchase-quotation" element={<ProtectedRoute module="quotations" action="create"><CreatePurchaseQuotation /></ProtectedRoute>} />
          <Route path="/purchase-quotations/update-purchase-quotation" element={<ProtectedRoute module="quotations" action="edit"><UpdatePurchaseQuotation /></ProtectedRoute>} />

          {/* Returned Items */}
          <Route path="/returned-items" element={<ProtectedRoute module="returned_items"><ReturnedItems /></ProtectedRoute>} />
          <Route path="/returned-items/create-returned-item" element={<ProtectedRoute module="returned_items" action="create"><CreateReturnedItem /></ProtectedRoute>} />
          <Route path="/returned-items/update-returned-item" element={<ProtectedRoute module="returned_items" action="edit"><UpdateReturnedItem /></ProtectedRoute>} />

          {/* Projects */}
          <Route path="/projects" element={<ProtectedRoute module="projects"><Projects /></ProtectedRoute>} />
          <Route path="/projects/create-project" element={<ProtectedRoute module="projects" action="create"><CreateProject /></ProtectedRoute>} />
          <Route path="/projects/view-project" element={<ProtectedRoute module="projects" ><ViewProject /></ProtectedRoute>} />
          <Route path="/projects/create-task" element={<ProtectedRoute module="projects" action="create"><CreateProjectTask /></ProtectedRoute>} />
          <Route path="/projects/update-task" element={<ProtectedRoute module="projects" action="edit"><UpdateProjectTask /></ProtectedRoute>} />

          {/* Backlog */}
          <Route path="/backlog" element={<ProtectedRoute><Backlog /></ProtectedRoute>} />
          <Route path="/backlog/upload" element={<ProtectedRoute phone><PhoneOr phone={<PhoneUpload />}><BacklogUpload /></PhoneOr></ProtectedRoute>} />
          <Route path="/backlog/glossary" element={<ProtectedRoute><BacklogGlossary /></ProtectedRoute>} />
          {/* The breadcrumb links "review" on its own; there is no list there. */}
          <Route path="/backlog/review" element={<Navigate to="/backlog" replace />} />
          <Route path="/backlog/review/:id" element={<ProtectedRoute><BacklogReviewRoute /></ProtectedRoute>} />
          {/* The entry screens: the only routes a data entry account can reach. */}
          <Route path="/backlog/work" element={<ProtectedRoute entry><BacklogWorkQueue /></ProtectedRoute>} />
          <Route path="/backlog/work/:id" element={<ProtectedRoute entry><BacklogWorkRoute /></ProtectedRoute>} />

          {/* Accounting */}
          <Route path="/accounting" element={<ProtectedRoute module="accounting"><Accounting /></ProtectedRoute>} />
          <Route path="/accounting/create-transaction" element={<ProtectedRoute module="accounting" action="create"><CreateTransaction /></ProtectedRoute>} />
          <Route path="/accounting/update-transaction" element={<ProtectedRoute module="accounting" action="edit"><UpdateTransaction /></ProtectedRoute>} />
          <Route path="/accounting/book-of-business" element={<ProtectedRoute module="accounting"><BookOfBusiness /></ProtectedRoute>} />
          {/* The Daily Book became the Book of Business; old links still land. */}
          <Route path="/accounting/daily-book" element={<Navigate to="/accounting/book-of-business" replace />} />
          <Route path="/accounting/ledgers" element={<ProtectedRoute module="accounting"><Ledgers /></ProtectedRoute>} />
          {/* The same screen as /people/view-person, addressed from the
              accounting side. Two routes rather than one plus remembered state:
              the URL is what the breadcrumb reads, what Back follows and what
              survives a refresh, so the way in has to be in the path. */}
          <Route path="/accounting/ledgers/view-person" element={<ProtectedRoute module="accounting"><Person /></ProtectedRoute>} />
          <Route path="/accounting/accounts" element={<ProtectedRoute module="accounting"><MoneyAccounts /></ProtectedRoute>} />
          <Route path="/accounting/cheques" element={<ProtectedRoute module="accounting"><Cheques /></ProtectedRoute>} />

          {/* Targets */}
          <Route path="/targets" element={<ProtectedRoute module="targets"><Targets /></ProtectedRoute>} />
          <Route path="/targets/create-target" element={<ProtectedRoute module="targets" action="create"><CreateTarget /></ProtectedRoute>} />
          <Route path="/targets/update-target" element={<ProtectedRoute module="targets" action="edit"><UpdateTarget /></ProtectedRoute>} />
          <Route path="/targets/create-data-point" element={<ProtectedRoute module="targets" action="create"><CreateManualDataPoint /></ProtectedRoute>} />

          {/* Employees — admin only (ProtectedRoute token check; page itself guards role) */}
          <Route path="/employees" element={<ProtectedRoute module="employees" action="create"><Employees /></ProtectedRoute>} />

          {/* Business settings: owners, and employees with business_settings.view (edit to change) */}
          <Route path="/settings/business" element={<ProtectedRoute module="business_settings"><BusinessSettings /></ProtectedRoute>} />
          {/* The breadcrumb links "settings" to /settings */}
          <Route path="/settings" element={<Navigate to="/settings/business" replace />} />

          {/* Public */}
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/register" element={<Register />} />

          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
      </BrowserRouter>
    <ToastContainer />
    </TooltipProvider>
  </QueryClientProvider>
)};

export default App;
