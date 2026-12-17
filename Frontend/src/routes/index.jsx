import React from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import MainLayout from "../layouts/MainLayout";

import Inventory from "../pages/InventoryPage/InventoryPage";
import VendorsPage from "../pages/VendorsPage/VendorsPage";
import EventOrdersPage from "../pages/EventOrdersPage/EventOrdersPage";
import ExpensesPage from "../pages/ExpensesPage/ExpensesPage";
import AccountingPage from "../pages/AccountingPage/AccountingPage";
import DailyLedgerPage from "../pages/DailyLedgerPage/DailyLedgerPage";
import HomeExpensesPage from "../pages/HomeExpensesPage/HomeExpensesPage";
import CreditCardPage from "../pages/CreditCardPage/CreditCardPage";
import CCLoanPage from "../pages/CCLoanPage/CCLoanPage";
import MarketingPage from "../pages/MarketingPage/MarketingPage";
import DashboardPage from "../pages/DashboardPage/DashboardPage";
import ProtectedRoute from "../components/ProtectedRoute/ProtectedRoute";
import AuthPage from "../pages/LoginPage/LoginPage";
import WorkingOnItPage from "../pages/WorkingOnItPage/WorkingOnItPage";
import CustomerCreditPage from "../pages/CustomerCreditPage/CustomerCreditPage";
import StaffPage from "../pages/StaffPage/StaffPage";
import { ConfigProvider } from "antd";
import { themeConfig } from "../theme";

const AppRouter = () => (
  <ConfigProvider theme={themeConfig}>
    <BrowserRouter>
    <Routes>
      <Route path="/login" element={<AuthPage mode={"login"} />} />
      <Route path="/signup" element={<AuthPage mode={"signup"} />} />
      
      <Route path="/" element={<ProtectedRoute><MainLayout /></ProtectedRoute>}>
        <Route index element={<DashboardPage />} />
        <Route path="event-orders" element={<EventOrdersPage />} />
        <Route path="customer-credit" element={<CustomerCreditPage />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="accounting" element={<AccountingPage />} />
        <Route path="ledger" element={<DailyLedgerPage />} />
        <Route path="home-expenses" element={<HomeExpensesPage />} />
        <Route path="credit-cards" element={<CreditCardPage />} />
        <Route path="cc-loans" element={<CCLoanPage />} />
        <Route path="marketing" element={<MarketingPage />} />
        <Route path="expenses" element={<ExpensesPage />} />
        <Route path="vendors" element={<VendorsPage />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="working-on-it" element={<WorkingOnItPage />} />
      </Route>
    </Routes>
  </BrowserRouter>
  </ConfigProvider>
);

export default AppRouter;
