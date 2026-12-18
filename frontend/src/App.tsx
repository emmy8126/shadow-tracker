import { Routes, Route } from "react-router-dom";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import RequireSignIn from "@/components/auth/RequireSignIn";
import AppShell from "@/components/AppShell";
import { SignInPage, SignUpPage } from "@/pages/AuthPages";
import DashboardPage from "@/pages/Dashboard";
import LotsPage from "@/pages/Lots";
import FabricsPage from "@/pages/Fabrics";
import HistoryPage from "@/pages/History";
import ReportsPage from "@/pages/Reports";
import TeamPage from "@/pages/Team";
import PaymentsPage from "@/pages/Payments";
import DepartmentPage from "@/pages/Department";
import VendorsPage from "@/pages/Vendors";
import BillsPage from "@/pages/Bills";
import NewBillPage from "@/pages/NewBill";
import CustomersPage from "@/pages/Customers";
import StatementPage from "@/pages/Statement";
import LedgersPage from "@/pages/Ledgers";
import LedgerStatementPage from "@/pages/LedgerStatement";
import BulkFabricsPage from "@/pages/BulkFabrics";
import PrintTagsPage from "@/pages/PrintTags";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route path="/sign-in/*" element={<SignInPage />} />
        <Route path="/sign-up/*" element={<SignUpPage />} />
        <Route
          path="/print/tags"
          element={
            <RequireSignIn>
              <PrintTagsPage />
            </RequireSignIn>
          }
        />
        <Route
          element={
            <RequireSignIn>
              <AppShell />
            </RequireSignIn>
          }
        >
          <Route path="/" element={<DashboardPage />} />
          <Route path="/lots" element={<LotsPage />} />
          <Route path="/fabrics" element={<FabricsPage />} />
          <Route path="/fabrics/bulk" element={<BulkFabricsPage />} />
          <Route path="/vendors" element={<VendorsPage />} />
          <Route path="/bills" element={<BillsPage />} />
          <Route path="/bills/new" element={<NewBillPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/customers/:id/statement" element={<StatementPage />} />
          <Route path="/ledgers" element={<LedgersPage />} />
          <Route path="/ledgers/:party/:id" element={<LedgerStatementPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/team" element={<TeamPage />} />
          <Route path="/payments" element={<PaymentsPage />} />
          <Route path="/department/:dept" element={<DepartmentPage />} />
          <Route path="*" element={<DashboardPage />} />
        </Route>
      </Routes>
    </ClerkAuthProvider>
  );
}
