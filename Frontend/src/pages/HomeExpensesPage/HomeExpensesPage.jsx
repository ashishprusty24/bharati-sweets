import React, { useState, useEffect, useMemo } from "react";
import {
  Card, Row, Col, Table, Button, InputNumber, Input, Select, DatePicker,
  Modal, Form, message, Typography, Space, Tag, Statistic, Popconfirm,
  Grid, Progress, Badge, Avatar, Tooltip
} from "antd";
import {
  PlusOutlined, DeleteOutlined, EditOutlined, HomeOutlined,
  TeamOutlined, ShoppingOutlined, CreditCardOutlined, UserOutlined,
  WalletOutlined, BankOutlined, SearchOutlined, CalendarOutlined,
  BellOutlined, ArrowUpOutlined, FolderOutlined, DollarOutlined,
  SettingOutlined, FilePdfOutlined
} from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";
import { exportReportPDF, formatPdfCurrency } from "../../utils/pdfExport";

const { Title, Text } = Typography;
const { Option } = Select;
const { RangePicker } = DatePicker;
const { useBreakpoint } = Grid;

const CATEGORY_CONFIG = {
  home_intake: { label: "Home Intake", color: "#ec4899", bg: "#fce7f3", icon: <HomeOutlined /> },
  staff_salary: { label: "Staff Salary", color: "#3b82f6", bg: "#dbeafe", icon: <TeamOutlined /> },
  supplier_payment: { label: "Supplier Payment", color: "#f59e0b", bg: "#fef3c7", icon: <ShoppingOutlined /> },
  personal: { label: "Personal", color: "#8b5cf6", bg: "#f3e8ff", icon: <UserOutlined /> },
  credit_card_bill: { label: "Credit Card Bill", color: "#ef4444", bg: "#fee2e2", icon: <CreditCardOutlined /> },
  cc_loan: { label: "CC Loan", color: "#0d7377", bg: "#f0fdfa", icon: <BankOutlined /> },
  cc_loan_repayment: { label: "CC Loan Repayment", color: "#059669", bg: "#ecfdf5", icon: <BankOutlined /> },
  other: { label: "Other", color: "#64748b", bg: "#f1f5f9", icon: <WalletOutlined /> },
};

const SOURCE_CONFIG = {
  home_cash: { label: "Home Cash", color: "#10b981", bg: "#e6f4ea", icon: <WalletOutlined /> },
  bank_account: { label: "Bank Account", color: "#6366f1", bg: "#f3e8ff", icon: <BankOutlined /> },
  credit_card: { label: "Credit Card", color: "#ef4444", bg: "#fee2e2", icon: <CreditCardOutlined /> },
  cc_loan: { label: "CC Loan", color: "#0d7377", bg: "#e6f4f1", icon: <BankOutlined /> },
};

const QUICK_AMOUNTS = [500, 1000, 2000, 5000, 10000];

const Sparkline = ({ color }) => {
  return (
    <svg width="100%" height="28" viewBox="0 0 120 28" fill="none" style={{ marginTop: 8 }}>
      <path
        d="M0 20 C 15 10, 30 25, 45 12 C 60 2, 75 18, 90 8 C 105 0, 115 15, 120 10 L 120 28 L 0 28 Z"
        fill={`url(#gradient-${color.replace('#', '')})`}
        opacity="0.3"
      />
      <path
        d="M0 20 C 15 10, 30 25, 45 12 C 60 2, 75 18, 90 8 C 105 0, 115 15, 120 10"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
      />
      <defs>
        <linearGradient id={`gradient-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.8" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
    </svg>
  );
};

const HomeExpensesPage = () => {
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const navigate = useNavigate();

  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [selectedPaymentSource, setSelectedPaymentSource] = useState("home_cash");
  const [selectedCategory, setSelectedCategory] = useState("other");
  const [ccLoanAccounts, setCcLoanAccounts] = useState([]);
  const [creditCards, setCreditCards] = useState([]);

  // Filters
  const [searchText, setSearchText] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [datePreset, setDatePreset] = useState("from_corrected");
  const [dateRange, setDateRange] = useState([dayjs("2026-10-01").startOf("day"), dayjs().endOf("day")]);

  const [effectiveCutoffDate, setEffectiveCutoffDate] = useState(null);

  const [form] = Form.useForm();
  const [openingBalanceModalOpen, setOpeningBalanceModalOpen] = useState(false);
  const [openingBalanceForm] = Form.useForm();
  const [savingOpeningBalance, setSavingOpeningBalance] = useState(false);

  const handleOpenOpeningBalanceModal = async () => {
    try {
      const res = await api.get("/home-expenses/opening-balance");
      if (res) {
        openingBalanceForm.setFieldsValue({
          cashOpeningBalance: res.cashOpeningBalance || 0,
          bankOpeningBalance: res.bankOpeningBalance || 0,
          effectiveDate: res.effectiveDate ? dayjs(res.effectiveDate) : dayjs("2026-10-01"),
          notes: res.notes || "",
        });
      }
    } catch (e) {
      const currentOp = summary?.homeIntakeSummary?.openingBalance;
      openingBalanceForm.setFieldsValue({
        cashOpeningBalance: currentOp?.cash || 0,
        bankOpeningBalance: currentOp?.bank || 0,
        effectiveDate: currentOp?.effectiveDate ? dayjs(currentOp.effectiveDate) : dayjs("2026-10-01"),
        notes: currentOp?.notes || "",
      });
    }
    setOpeningBalanceModalOpen(true);
  };

  const handleSaveOpeningBalance = async () => {
    try {
      const values = await openingBalanceForm.validateFields();
      setSavingOpeningBalance(true);
      const payload = {
        cashOpeningBalance: values.cashOpeningBalance || 0,
        bankOpeningBalance: values.bankOpeningBalance || 0,
        effectiveDate: values.effectiveDate ? values.effectiveDate.format("YYYY-MM-DD") : "2026-10-01",
        notes: values.notes || "",
      };
      await api.post("/home-expenses/opening-balance", payload);
      message.success("Home Intake Opening Balance updated successfully!");
      setOpeningBalanceModalOpen(false);
      fetchSummary();
      fetchExpenses();
    } catch (err) {
      console.error("Error saving opening balance:", err);
      message.error(err.message || "Failed to save opening balance");
    } finally {
      setSavingOpeningBalance(false);
    }
  };

  const handlePresetChange = (preset) => {
    setDatePreset(preset);
    if (preset === "today") {
      setDateRange([dayjs().startOf("day"), dayjs().endOf("day")]);
    } else if (preset === "this_week") {
      setDateRange([dayjs().startOf("week"), dayjs().endOf("week")]);
    } else if (preset === "this_month") {
      setDateRange([dayjs().startOf("month"), dayjs().endOf("month")]);
    } else if (preset === "from_corrected") {
      const cutoff = effectiveCutoffDate || dayjs("2026-10-01");
      setDateRange([cutoff.startOf("day"), dayjs().endOf("day")]);
    } else if (preset === "all") {
      setDateRange(null);
    }
  };

  const fetchExpenses = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (dateRange && dateRange[0]) params.append("startDate", dateRange[0].format("YYYY-MM-DD"));
      if (dateRange && dateRange[1]) params.append("endDate", dateRange[1].format("YYYY-MM-DD"));
      if (!dateRange || (!dateRange[0] && !dateRange[1])) {
        params.append("allTime", "true");
        params.append("raw", "true");
      }

      const data = await api.get(`/home-expenses?${params.toString()}`);
      setExpenses(data || []);
    } catch (err) {
      message.error("Failed to fetch expenses");
    } finally {
      setLoading(false);
    }
  };

  const fetchSummary = async () => {
    try {
      const params = new URLSearchParams();
      if (datePreset === "from_corrected") {
        params.append("allTime", "true");
      } else if (datePreset === "all") {
        params.append("allTime", "true");
        params.append("raw", "true");
      } else {
        if (dateRange && dateRange[0]) params.append("startDate", dateRange[0].format("YYYY-MM-DD"));
        if (dateRange && dateRange[1]) params.append("endDate", dateRange[1].format("YYYY-MM-DD"));
      }

      const data = await api.get(`/home-expenses/summary?${params.toString()}`);
      setSummary(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchExpenses();
    fetchSummary();
  }, [dateRange, datePreset]);

  const refreshCCData = async () => {
    try {
      const [loanData, cardData] = await Promise.all([
        api.get("/cc-loans"),
        api.get("/credit-cards"),
      ]);
      setCcLoanAccounts(loanData || []);
      setCreditCards(cardData || []);
    } catch (err) {
      console.error("Failed to fetch CC Loan / Credit Card accounts:", err);
    }
  };

  // Fetch effective cutoff date and CC Loan / Credit Card accounts on mount
  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const setting = await api.get("/home-expenses/opening-balance");
        if (setting?.effectiveDate) {
          const cutoff = dayjs(setting.effectiveDate);
          setEffectiveCutoffDate(cutoff);
          // Update the date range to use the actual effective date
          setDateRange([cutoff.startOf("day"), dayjs().endOf("day")]);
        }
      } catch (err) {
        console.error("Failed to fetch opening balance setting:", err);
      }
      await refreshCCData();
    };
    fetchInitialData();
  }, []);

  const filteredExpenses = useMemo(() => {
    let list = expenses;
    if (filterCategory && filterCategory !== "all") {
      list = list.filter((e) => e.category === filterCategory);
    }
    if (searchText) {
      const lower = searchText.toLowerCase();
      list = list.filter(
        (e) =>
          e.description?.toLowerCase().includes(lower) ||
          e.category?.toLowerCase().includes(lower) ||
          e.paymentSource?.toLowerCase().includes(lower) ||
          e.notes?.toLowerCase().includes(lower)
      );
    }
    return list;
  }, [expenses, filterCategory, searchText]);

  const isExcludedFromPeriodExpense = (e) =>
    e.category === "home_intake" ||
    e.category === "staff_salary" ||
    e.category === "cc_loan" ||
    e.paymentSource === "credit_card" ||
    e.paymentSource === "cc_loan";

  const totalAmount = useMemo(() => {
    if (filterCategory === "all") {
      return filteredExpenses
        .filter((e) => !isExcludedFromPeriodExpense(e))
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);
    }
    return filteredExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  }, [filteredExpenses, filterCategory]);

  const activeExpenseCount = useMemo(() => {
    if (filterCategory === "all") {
      return filteredExpenses.filter((e) => !isExcludedFromPeriodExpense(e)).length;
    }
    return filteredExpenses.length;
  }, [filteredExpenses, filterCategory]);

  // Category counts for pill tabs
  const categoryCounts = useMemo(() => {
    const counts = { all: expenses.length };
    Object.keys(CATEGORY_CONFIG).forEach(cat => {
      counts[cat] = expenses.filter(e => e.category === cat).length;
    });
    return counts;
  }, [expenses]);

  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (submitting) return;
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const rawLoanId = values.ccLoanId || (editingExpense && editingExpense.ccLoanId);
      const rawCardId = values.creditCardId || (editingExpense && editingExpense.creditCardId);
      const payload = {
        ...values,
        category: values.category || (editingExpense && editingExpense.category) || "other",
        date: values.date.format("YYYY-MM-DD"),
        ccLoanId: (typeof rawLoanId === "object" ? rawLoanId?._id : rawLoanId) || undefined,
        creditCardId: (typeof rawCardId === "object" ? rawCardId?._id : rawCardId) || undefined,
      };

      if (editingExpense) {
        await api.put(`/home-expenses/${editingExpense._id}`, payload);
        message.success("Expense updated successfully");
      } else {
        await api.post("/home-expenses", payload);
        message.success("Expense added successfully");
      }

      setModalVisible(false);
      setEditingExpense(null);
      form.resetFields();
      fetchExpenses();
      fetchSummary();
      refreshCCData();
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.response?.data?.message || "Failed to save expense");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/home-expenses/${id}`);
      message.success("Expense deleted");
      fetchExpenses();
      fetchSummary();
      refreshCCData();
    } catch (err) {
      message.error("Failed to delete expense");
    }
  };

  const openEditModal = (expense) => {
    setEditingExpense(expense);
    const pSource = expense.paymentSource || "home_cash";
    const cat = expense.category || "other";
    setSelectedPaymentSource(pSource);
    setSelectedCategory(cat);
    const rawLoanId = expense.ccLoanId?._id || expense.ccLoanId;
    const rawCardId = expense.creditCardId?._id || expense.creditCardId;
    const needsLoan = pSource === "cc_loan" || cat === "cc_loan" || cat === "cc_loan_repayment";
    const needsCard = pSource === "credit_card" || cat === "credit_card_bill";
    const defaultLoanId = rawLoanId || (needsLoan && ccLoanAccounts.length > 0 ? ccLoanAccounts[0]._id : undefined);
    const defaultCardId = rawCardId || (needsCard && creditCards.length > 0 ? creditCards[0]._id : undefined);

    form.setFieldsValue({
      ...expense,
      date: dayjs(expense.date),
      paymentSource: pSource,
      ccLoanId: defaultLoanId,
      creditCardId: defaultCardId,
    });
    setModalVisible(true);
  };

  const openAddModal = () => {
    setEditingExpense(null);
    form.resetFields();
    form.setFieldsValue({
      date: dayjs(),
      paymentSource: "home_cash",
      category: "other",
      ccLoanId: ccLoanAccounts.length > 0 ? ccLoanAccounts[0]._id : undefined,
      creditCardId: creditCards.length > 0 ? creditCards[0]._id : undefined,
    });
    setSelectedPaymentSource("home_cash");
    setSelectedCategory("other");
    setModalVisible(true);
  };

  const columns = [
    {
      title: "Date ↕",
      dataIndex: "date",
      key: "date",
      width: 140,
      render: (d) => {
        const dateObj = dayjs(d);
        return (
          <div>
            <Text strong style={{ color: "#0f172a", fontSize: 13, display: "block" }}>
              {dateObj.format("DD MMM YYYY")}
            </Text>
            <Text type="secondary" style={{ fontSize: 11 }}>
              {dateObj.format("dddd")}
            </Text>
          </div>
        );
      },
      sorter: (a, b) => dayjs(a.date).unix() - dayjs(b.date).unix(),
    },
    {
      title: "Description",
      dataIndex: "description",
      key: "description",
      render: (text, record) => (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Text strong style={{ color: "#0f172a", fontSize: 14 }}>{text}</Text>
            {record.sourceTag === "daily_ledger" && (
              <Tag color="cyan" style={{ fontSize: 10, borderRadius: 6, margin: 0, padding: "0 6px", fontWeight: 600 }}>
                From Daily Ledger
              </Tag>
            )}
          </div>
          {record.notes ? (
            <Text type="secondary" style={{ fontSize: 11 }}>{record.notes}</Text>
          ) : (
            <Text type="secondary" style={{ fontSize: 11 }}>{record.category === "home_intake" ? "Home intake transfer" : "General expense entry"}</Text>
          )}
        </div>
      ),
    },
    {
      title: "Category",
      dataIndex: "category",
      key: "category",
      width: 160,
      render: (cat) => {
        const cfg = CATEGORY_CONFIG[cat] || CATEGORY_CONFIG.other;
        return (
          <Tag
            icon={cfg.icon}
            style={{
              color: cfg.color,
              background: cfg.bg,
              border: `1px solid ${cfg.color}33`,
              borderRadius: 8,
              padding: "4px 10px",
              fontWeight: 600,
              fontSize: 12,
              margin: 0
            }}
          >
            {cfg.label}
          </Tag>
        );
      },
    },
    {
      title: "Debit / Paid From",
      dataIndex: "paymentSource",
      key: "paymentSource",
      width: 150,
      render: (src, record) => {
        const cfg = SOURCE_CONFIG[src] || SOURCE_CONFIG.home_cash;
        const subText =
          src === "cc_loan" && record.ccLoanId?.accountName
            ? ` (${record.ccLoanId.accountName})`
            : src === "credit_card" && record.creditCardId?.cardName
            ? ` (${record.creditCardId.cardName})`
            : "";
        return (
          <Tag
            icon={cfg.icon}
            style={{
              color: cfg.color,
              background: cfg.bg,
              border: `1px solid ${cfg.color}33`,
              borderRadius: 8,
              padding: "4px 10px",
              fontWeight: 600,
              fontSize: 12,
              margin: 0
            }}
          >
            {cfg.label}{subText}
          </Tag>
        );
      },
    },
    {
      title: "Amount ↕",
      dataIndex: "amount",
      key: "amount",
      width: 130,
      align: "right",
      render: (amt) => (
        <Text strong style={{ color: "#e11d48", fontSize: 15, fontWeight: 800 }}>
          ₹{Number(amt).toLocaleString("en-IN")}
        </Text>
      ),
      sorter: (a, b) => a.amount - b.amount,
    },
    {
      title: "Actions",
      key: "actions",
      width: 90,
      align: "center",
      render: (_, record) => (
        <Space size={6}>
          <Button
            type="text"
            icon={<EditOutlined style={{ color: "#3b82f6", fontSize: 14 }} />}
            onClick={() => openEditModal(record)}
            style={{ background: "#eff6ff", borderRadius: 8, width: 32, height: 32, padding: 0 }}
          />
          <Popconfirm
            title="Delete this expense?"
            description="This will also update synchronized entries."
            onConfirm={() => handleDelete(record._id)}
            okText="Delete"
            cancelText="Cancel"
            okButtonProps={{ danger: true }}
          >
            <Button
              type="text"
              danger
              icon={<DeleteOutlined style={{ fontSize: 14 }} />}
              style={{ background: "#fef2f2", borderRadius: 8, width: 32, height: 32, padding: 0 }}
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const staffSalarySum = summary?.byCategory?.staff_salary || 0;
  const supplierPaySum = summary?.byCategory?.supplier_payment || 0;
  const staffShareDenom = totalAmount + staffSalarySum;
  const staffPct = staffShareDenom > 0 ? Math.round((staffSalarySum / staffShareDenom) * 100) : 0;
  const supplierPct = totalAmount > 0 ? Math.round((supplierPaySum / totalAmount) * 100) : 0;

  const ccCardOutstanding = useMemo(
    () => (creditCards || []).reduce((s, c) => s + (Number(c.currentOutstanding) || 0), 0),
    [creditCards]
  );
  const ccLoanUtilized = useMemo(
    () => (ccLoanAccounts || []).reduce((s, l) => s + (Number(l.currentUtilized) || 0), 0),
    [ccLoanAccounts]
  );
  const totalCCLiability = ccCardOutstanding + ccLoanUtilized;
  const periodCCSpent = summary?.homeIntakeSummary?.spent?.creditCard || 0;
  const periodCCLoanSpent = summary?.homeIntakeSummary?.spent?.ccLoan || 0;
  const periodCCBillPaid = summary?.byCategory?.credit_card_bill || 0;
  const periodCCLoanRepaid = summary?.byCategory?.cc_loan_repayment || 0;

  const handleDownloadPDF = () => {
    const periodLabel =
      datePreset === "all"
        ? "All Time"
        : dateRange?.[0] && dateRange?.[1]
        ? `${dateRange[0].format("DD MMM YYYY")} to ${dateRange[1].format("DD MMM YYYY")}`
        : "Selected Period";
    const categoryLabel =
      filterCategory === "all"
        ? "All Categories"
        : CATEGORY_CONFIG[filterCategory]?.label || filterCategory;

    exportReportPDF({
      title: "Expenses & Home Intake Report",
      subtitle: `Period: ${periodLabel} | Category: ${categoryLabel} | Entries: ${filteredExpenses.length}`,
      filename: `expenses-report-${dayjs().format("YYYY-MM-DD")}.pdf`,
      summaryItems: [
        { label: "Period Net Outflows", value: formatPdfCurrency(totalAmount) },
        {
          label: "Home Intake Balance",
          value: formatPdfCurrency(summary?.homeIntakeSummary?.remaining?.total || 0),
        },
        { label: "Staff Salary (Period)", value: formatPdfCurrency(staffSalarySum) },
        { label: "Supplier Payments", value: formatPdfCurrency(supplierPaySum) },
        { label: "CC & Loan Liability", value: formatPdfCurrency(totalCCLiability) },
        { label: "Filtered Entries", value: String(filteredExpenses.length) },
      ],
      sections: [
        {
          heading: "Expense & Intake Ledger",
          columns: [
            { key: "date", label: "Date", width: 72 },
            { key: "description", label: "Description", width: 145 },
            { key: "category", label: "Category", width: 92 },
            { key: "paymentSource", label: "Paid From", width: 95 },
            { key: "amount", label: "Amount", width: 78, align: "right" },
            { key: "notes", label: "Notes", width: 93 },
          ],
          rows: filteredExpenses.map((e) => ({
            date: dayjs(e.date).format("DD MMM YYYY"),
            description: e.description || "-",
            category: CATEGORY_CONFIG[e.category]?.label || e.category || "Other",
            paymentSource: SOURCE_CONFIG[e.paymentSource]?.label || e.paymentSource || "Home Cash",
            amount: formatPdfCurrency(e.amount || 0),
            notes: e.notes || "-",
          })),
          footerText: `Filtered Entries: ${filteredExpenses.length} | Period Total Outflows: ${formatPdfCurrency(totalAmount)}`,
          emptyText: "No expense entries found for the selected filter.",
        },
      ],
    });
  };

  return (
    <div>
      {/* ── TOP RIGHT ACTION BAR ── */}
      <div
        style={{
          display: "flex",
          justifyContent: isMobile ? "stretch" : "flex-end",
          gap: 10,
          flexWrap: "wrap",
          marginBottom: 16,
        }}
      >
        <Button
          size="large"
          icon={<FilePdfOutlined />}
          onClick={handleDownloadPDF}
          style={{
            flex: isMobile ? "1 1 140px" : "none",
            height: 42,
            padding: "0 18px",
            borderRadius: 12,
            fontWeight: 600,
            borderColor: "#4a151b",
            color: "#4a151b",
          }}
        >
          Download PDF
        </Button>
        <Button
          type="primary"
          size="large"
          icon={<PlusOutlined />}
          onClick={openAddModal}
          style={{
            flex: isMobile ? "1 1 160px" : "none",
            height: 42,
            padding: "0 24px",
            borderRadius: 12,
            fontWeight: 700,
            background: "#4a151b",
            borderColor: "#4a151b",
            boxShadow: "0 4px 14px rgba(99, 102, 241, 0.35)",
          }}
        >
          Add New Expense
        </Button>
      </div>

      {/* ── 1. METRIC CARDS ROW (5 CARDS) ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fit, minmax(250px, 1fr))",
          gap: 14,
          marginBottom: 20,
        }}
      >
        {/* Card 1: Total Period Expenses */}
        <div style={{ minWidth: 0 }}>
          <Card
            bordered={false}
            style={{
              borderRadius: 16,
              background: "#ffffff",
              boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
              border: "1px solid #f1f5f9",
              padding: 0,
              height: "100%",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between"
            }}
            bodyStyle={{ padding: "14px 14px 0 14px" }}
          >
            <div>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: "#f3e8ff", color: "#8b5cf6", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, marginBottom: 8 }}>
                <WalletOutlined />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 4 }}>
                <Text style={{ color: "#94a3b8", fontWeight: 600, fontSize: 11, letterSpacing: "0.4px" }}>TOTAL PERIOD EXPENSES</Text>
                {filterCategory === "all" && (
                  <Tooltip title="Net actual outflow. Excludes staff salary (shown separately), credit card/loan borrowings (counted when bills/repayments are paid), and home intake.">
                    <Tag color="purple" style={{ margin: 0, fontSize: 10, borderRadius: 6, padding: "0 6px", fontWeight: 600 }}>Net Outflow</Tag>
                  </Tooltip>
                )}
              </div>
              <div style={{ marginTop: 2 }}>
                <Title level={3} style={{ margin: 0, fontWeight: 800, fontSize: "clamp(19px, 1.5vw, 22px)", lineHeight: 1.25, wordBreak: "break-word", color: "#0f172a" }}>
                  ₹{totalAmount.toLocaleString("en-IN")}
                </Title>
              </div>
              <Text style={{ color: "#94a3b8", fontSize: 11, marginTop: 2, display: "block" }}>
                {filterCategory === "all" ? `${activeExpenseCount} expense payments` : `${filteredExpenses.length} transactions recorded`}
              </Text>
            </div>
            <Sparkline color="#8b5cf6" />
          </Card>
        </div>

        {/* Card 2: Home Intake Balance */}
        <div style={{ minWidth: 0 }}>
          <Card
            bordered={false}
            style={{
              borderRadius: 16,
              background: "#ffffff",
              boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
              border: "1px solid #f1f5f9",
              height: "100%",
              overflow: "hidden",
            }}
            bodyStyle={{ padding: 14 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: "#fce7f3", color: "#ec4899", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>
                <HomeOutlined />
              </div>
              <Tooltip title="Set / Reconcile Home Intake Opening Balance">
                <Button
                  size="small"
                  icon={<SettingOutlined />}
                  onClick={handleOpenOpeningBalanceModal}
                  style={{
                    height: 26,
                    width: 26,
                    padding: 0,
                    borderRadius: 8,
                    background: "#fce7f3",
                    color: "#ec4899",
                    borderColor: "#fbcfe8",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                />
              </Tooltip>
            </div>
            <div style={{ marginTop: 8 }}>
              <Text style={{ color: "#ec4899", fontWeight: 700, fontSize: 11, letterSpacing: "0.4px" }}>HOME INTAKE BALANCE</Text>
              <div style={{ marginTop: 2 }}>
                <Title level={3} style={{ margin: 0, fontWeight: 800, fontSize: "clamp(19px, 1.5vw, 22px)", lineHeight: 1.25, wordBreak: "break-word", color: (summary?.homeIntakeSummary?.remaining?.total || 0) >= 0 ? "#0f172a" : "#e11d48" }}>
                  ₹{(summary?.homeIntakeSummary?.remaining?.total || 0).toLocaleString("en-IN")}
                </Title>
                <Text style={{ color: "#94a3b8", fontSize: 10, display: "block" }}>Remaining Balance</Text>
              </div>
              {summary?.homeIntakeSummary?.openingBalance?.total > 0 && (
                <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", maxWidth: "100%" }}>
                  <Tag
                    color="magenta"
                    style={{
                      fontSize: 10,
                      borderRadius: 8,
                      padding: "2px 8px",
                      margin: 0,
                      fontWeight: 600,
                      whiteSpace: "normal",
                      height: "auto",
                      lineHeight: 1.35,
                      maxWidth: "100%",
                    }}
                  >
                    Base from {dayjs(summary.homeIntakeSummary.openingBalance.effectiveDate).format("DD MMM")}: 💵 ₹{(summary.homeIntakeSummary.openingBalance.cash || 0).toLocaleString("en-IN")} | 🏦 ₹{(summary.homeIntakeSummary.openingBalance.bank || 0).toLocaleString("en-IN")}
                  </Tag>
                </div>
              )}
            </div>
            <div style={{ borderTop: "1px dashed #f1f5f9", marginTop: 8, paddingTop: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "2px 8px", fontSize: 10.5, marginBottom: 2 }}>
                <span style={{ color: "#10b981", fontWeight: 700 }}>📥 Received: ₹{(summary?.homeIntakeSummary?.totalReceived || 0).toLocaleString("en-IN")}</span>
                <span style={{ color: "#ef4444", fontWeight: 700 }}>📤 Spent: ₹{(summary?.homeIntakeSummary?.totalSpent || 0).toLocaleString("en-IN")}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "2px 8px", fontSize: 10.5 }}>
                <span style={{ color: "#10b981", fontWeight: 600 }}>💵 Cash: ₹{(summary?.homeIntakeSummary?.remaining?.cash || 0).toLocaleString("en-IN")}</span>
                <span style={{ color: "#3b82f6", fontWeight: 600 }}>🏦 Bank: ₹{(summary?.homeIntakeSummary?.remaining?.bank || 0).toLocaleString("en-IN")}</span>
              </div>
            </div>
          </Card>
        </div>

        {/* Card 3: Staff Salary */}
        <div style={{ minWidth: 0 }}>
          <Card
            bordered={false}
            style={{
              borderRadius: 16,
              background: "#ffffff",
              boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
              border: "1px solid #f1f5f9",
              height: "100%",
              overflow: "hidden",
            }}
            bodyStyle={{ padding: 14 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: "#dbeafe", color: "#3b82f6", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>
                <UserOutlined />
              </div>
              <Tag color="blue" bordered={false} style={{ borderRadius: 8, fontWeight: 700, margin: 0, fontSize: 11 }}>{staffPct}%</Tag>
            </div>
            <div style={{ marginTop: 8 }}>
              <Text style={{ color: "#94a3b8", fontWeight: 600, fontSize: 11, letterSpacing: "0.4px" }}>STAFF SALARY</Text>
              <div style={{ marginTop: 2 }}>
                <Title level={3} style={{ margin: 0, fontWeight: 800, fontSize: "clamp(19px, 1.5vw, 22px)", lineHeight: 1.25, wordBreak: "break-word", color: "#0f172a" }}>
                  ₹{staffSalarySum.toLocaleString("en-IN")}
                </Title>
              </div>
            </div>
            <div style={{ marginTop: 14 }}>
              <Progress percent={staffPct} strokeColor="#3b82f6" size="small" showInfo={false} />
              <Text style={{ color: "#94a3b8", fontSize: 10, marginTop: 4, display: "block" }}>
                {staffSalarySum === 0 ? "No salary paid this period" : `${staffPct}% of outflows (excl. from period total)`}
              </Text>
            </div>
          </Card>
        </div>

        {/* Card 4: Supplier Payment */}
        <div style={{ minWidth: 0 }}>
          <Card
            bordered={false}
            style={{
              borderRadius: 16,
              background: "#ffffff",
              boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
              border: "1px solid #f1f5f9",
              height: "100%",
              overflow: "hidden",
            }}
            bodyStyle={{ padding: 14 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: "#ffedd5", color: "#f97316", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>
                <ShoppingOutlined />
              </div>
              <Tag color="orange" bordered={false} style={{ borderRadius: 8, fontWeight: 700, margin: 0, fontSize: 11 }}>{supplierPct}%</Tag>
            </div>
            <div style={{ marginTop: 8 }}>
              <Text style={{ color: "#94a3b8", fontWeight: 600, fontSize: 11, letterSpacing: "0.4px" }}>SUPPLIER PAYMENT</Text>
              <div style={{ marginTop: 2 }}>
                <Title level={3} style={{ margin: 0, fontWeight: 800, fontSize: "clamp(19px, 1.5vw, 22px)", lineHeight: 1.25, wordBreak: "break-word", color: "#0f172a" }}>
                  ₹{(supplierPaySum || 0).toLocaleString("en-IN")}
                </Title>
              </div>
            </div>
            <div style={{ marginTop: 14 }}>
              <Progress percent={supplierPct} strokeColor="#f97316" size="small" showInfo={false} />
              <Text style={{ color: "#94a3b8", fontSize: 10, marginTop: 4, display: "block" }}>
                {supplierPct}% of total expenses
              </Text>
            </div>
          </Card>
        </div>

        {/* Card 5: CC Details (Credit Cards & CC Loan) */}
        <div style={{ minWidth: 0 }}>
          <Card
            bordered={false}
            style={{
              borderRadius: 16,
              background: "linear-gradient(135deg, #ffffff 0%, #f0fdfa 100%)",
              boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
              border: "1px solid #ccfbf1",
              height: "100%",
              overflow: "hidden",
            }}
            bodyStyle={{ padding: 14 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: "#fee2e2", color: "#ef4444", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>
                <CreditCardOutlined />
              </div>
              <Space size={4} wrap>
                <Tag
                  color="red"
                  style={{ margin: 0, fontSize: 10, borderRadius: 6, cursor: "pointer", fontWeight: 600 }}
                  onClick={() => navigate("/credit-cards")}
                >
                  Cards
                </Tag>
                <Tag
                  color="cyan"
                  style={{ margin: 0, fontSize: 10, borderRadius: 6, cursor: "pointer", fontWeight: 600 }}
                  onClick={() => navigate("/cc-loans")}
                >
                  CC Loan
                </Tag>
              </Space>
            </div>
            <div style={{ marginTop: 8 }}>
              <Text style={{ color: "#0f766e", fontWeight: 700, fontSize: 11, letterSpacing: "0.4px" }}>CC DETAILS (PAYABLES)</Text>
              <div style={{ marginTop: 2 }}>
                <Title level={3} style={{ margin: 0, fontWeight: 800, fontSize: "clamp(19px, 1.5vw, 22px)", lineHeight: 1.25, wordBreak: "break-word", color: totalCCLiability > 0 ? "#dc2626" : "#0f172a" }}>
                  ₹{totalCCLiability.toLocaleString("en-IN")}
                </Title>
                <Text style={{ color: "#94a3b8", fontSize: 10, display: "block" }}>
                  Total Card Due + CC Loan Used
                </Text>
              </div>
            </div>
            <div style={{ borderTop: "1px dashed #ccfbf1", marginTop: 8, paddingTop: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "2px 8px", fontSize: 10.5, marginBottom: 2 }}>
                <span style={{ color: "#ef4444", fontWeight: 700 }}>💳 Card Due: ₹{ccCardOutstanding.toLocaleString("en-IN")}</span>
                <span style={{ color: "#0d7377", fontWeight: 700 }}>🏦 Loan: ₹{ccLoanUtilized.toLocaleString("en-IN")}</span>
              </div>
              <div style={{ fontSize: 10.5, color: "#64748b", lineHeight: 1.4 }}>
                Period Card: ₹{periodCCSpent.toLocaleString("en-IN")} / Bill: ₹{periodCCBillPaid.toLocaleString("en-IN")}
              </div>
              <div style={{ fontSize: 10.5, color: "#64748b", lineHeight: 1.4 }}>
                Period Loan: ₹{periodCCLoanSpent.toLocaleString("en-IN")} / Repaid: ₹{periodCCLoanRepaid.toLocaleString("en-IN")}
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* ── 3. SEARCH & CONTROLS ROW A ── */}
      <Row gutter={[16, 12]} align="middle" style={{ marginBottom: 14 }}>
        <Col xs={24} md={10}>
          <Input
            placeholder="Search expenses by description, note..."
            prefix={<SearchOutlined style={{ color: "#94a3b8" }} />}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            allowClear
            style={{ borderRadius: 20, height: 40, background: "#ffffff", border: "1px solid #e2e8f0" }}
          />
        </Col>

        <Col xs={24} md={14} style={{ display: "flex", justifyContent: isMobile ? "flex-start" : "flex-end", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {/* Preset Buttons */}
          <div style={{ background: "#ffffff", padding: 3, borderRadius: 18, border: "1px solid #e2e8f0", display: "flex", gap: 2, flexWrap: "wrap" }}>
            <Button
              type={datePreset === "today" ? "primary" : "text"}
              onClick={() => handlePresetChange("today")}
              style={{ borderRadius: 14, height: 32, fontSize: 12, fontWeight: 600, background: datePreset === "today" ? "#6366f1" : "transparent" }}
            >
              Today
            </Button>
            <Button
              type={datePreset === "this_week" ? "primary" : "text"}
              onClick={() => handlePresetChange("this_week")}
              style={{ borderRadius: 14, height: 32, fontSize: 12, fontWeight: 600, background: datePreset === "this_week" ? "#6366f1" : "transparent" }}
            >
              This Week
            </Button>
            <Button
              type={datePreset === "this_month" ? "primary" : "text"}
              onClick={() => handlePresetChange("this_month")}
              style={{ borderRadius: 14, height: 32, fontSize: 12, fontWeight: 600, background: datePreset === "this_month" ? "#6366f1" : "transparent" }}
            >
              This Month
            </Button>
            <Button
              type={datePreset === "from_corrected" ? "primary" : "text"}
              onClick={() => handlePresetChange("from_corrected")}
              style={{ borderRadius: 14, height: 32, fontSize: 12, fontWeight: 600, background: datePreset === "from_corrected" ? "#10b981" : "transparent", color: datePreset === "from_corrected" ? "#fff" : undefined }}
            >
              ✅ Corrected
            </Button>
            <Button
              type={datePreset === "all" ? "primary" : "text"}
              onClick={() => handlePresetChange("all")}
              style={{ borderRadius: 14, height: 32, fontSize: 12, fontWeight: 600, background: datePreset === "all" ? "#6366f1" : "transparent" }}
            >
              All Time
            </Button>
          </div>

          <RangePicker
            value={dateRange}
            onChange={(dates) => {
              setDatePreset("custom");
              setDateRange(dates);
            }}
            style={{
              height: 38,
              borderRadius: 18,
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              width: isMobile ? "100%" : "auto",
              maxWidth: "100%",
            }}
            format="DD MMM YYYY"
          />
        </Col>
      </Row>

      {/* ── 4. CATEGORY FILTER PILL TABS ROW B ── */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
        <Button
          type={filterCategory === "all" ? "primary" : "default"}
          onClick={() => setFilterCategory("all")}
          style={{
            borderRadius: 16,
            height: 34,
            fontWeight: 600,
            fontSize: 12,
            background: filterCategory === "all" ? "#6366f1" : "#ffffff",
            borderColor: filterCategory === "all" ? "#6366f1" : "#e2e8f0",
            color: filterCategory === "all" ? "#ffffff" : "#475569"
          }}
        >
          All ({categoryCounts.all || 0})
        </Button>

        {Object.entries(CATEGORY_CONFIG).map(([key, cfg]) => {
          const isSelected = filterCategory === key;
          const count = categoryCounts[key] || 0;
          return (
            <Button
              key={key}
              onClick={() => setFilterCategory(key)}
              style={{
                borderRadius: 16,
                height: 34,
                fontWeight: 600,
                fontSize: 12,
                background: isSelected ? cfg.color : cfg.bg,
                borderColor: isSelected ? cfg.color : `${cfg.color}40`,
                color: isSelected ? "#ffffff" : cfg.color,
                display: "inline-flex",
                alignItems: "center",
                gap: 4
              }}
            >
              <span>{cfg.icon}</span>
              <span>{cfg.label} ({count})</span>
            </Button>
          );
        })}
      </div>

      {/* ── 5. DATA TABLE ── */}
      <Card
        bordered={false}
        style={{
          borderRadius: 20,
          background: "#ffffff",
          boxShadow: "0 2px 12px rgba(0,0,0,0.03)",
          border: "1px solid #f1f5f9",
        }}
        bodyStyle={{ padding: isMobile ? "10px" : "16px" }}
      >
        <Table
          columns={columns}
          dataSource={filteredExpenses}
          rowKey="_id"
          loading={loading}
          pagination={{ pageSize: 10, showSizeChanger: true }}
          size="middle"
          scroll={{ x: true }}
        />
      </Card>

      {/* ── 6. MODAL ── */}
      <Modal
        title={
          <Space>
            <div style={{ background: "#f3e8ff", padding: 8, borderRadius: 10, display: "flex" }}>
              <DollarOutlined style={{ color: "#8b5cf6", fontSize: 18 }} />
            </div>
            <span style={{ fontWeight: 700, fontSize: 18, color: "#0f172a" }}>
              {editingExpense ? "Edit Expense Entry" : "Record New Expense"}
            </span>
          </Space>
        }
        open={modalVisible}
        onCancel={() => {
          setModalVisible(false);
          setEditingExpense(null);
        }}
        onOk={handleSubmit}
        confirmLoading={submitting}
        okText={editingExpense ? "Update Expense" : "Save Expense"}
        okButtonProps={{ loading: submitting, style: { background: "#4a151b", borderColor: "#4a151b" } }}
        width={540}
        centered
        styles={{ body: { paddingTop: 16 } }}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="amount" label="Amount (₹)" rules={[{ required: true, message: "Enter amount" }]}>
            <InputNumber
              style={{ width: "100%", height: 48, borderRadius: 12, fontSize: 20, fontWeight: 700, color: "#e11d48" }}
              prefix="₹"
              placeholder="0.00"
              min={1}
            />
          </Form.Item>

          <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
            <Text type="secondary" style={{ fontSize: 11, alignSelf: "center", marginRight: 4 }}>Quick Amount:</Text>
            {QUICK_AMOUNTS.map((amt) => (
              <Tag
                key={amt}
                onClick={() => {
                  const current = form.getFieldValue("amount") || 0;
                  form.setFieldsValue({ amount: current + amt });
                }}
                style={{
                  cursor: "pointer",
                  borderRadius: 8,
                  padding: "4px 10px",
                  fontSize: 12,
                  fontWeight: 600,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                }}
              >
                +₹{amt.toLocaleString("en-IN")}
              </Tag>
            ))}
          </div>

          <Form.Item name="description" label="Description / Vendor Name" rules={[{ required: true, message: "Enter description" }]}>
            <Input placeholder="e.g., Staff salary for July, Kaju supplier payment, Electricity Bill" style={{ height: 42, borderRadius: 10 }} />
          </Form.Item>

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item name="category" label="Category" initialValue="other">
                <Select
                  placeholder="Select category"
                  style={{ height: 42 }}
                  onChange={(val) => {
                    setSelectedCategory(val);
                    if ((val === "cc_loan" || val === "cc_loan_repayment") && !form.getFieldValue("ccLoanId") && ccLoanAccounts.length > 0) {
                      form.setFieldsValue({ ccLoanId: ccLoanAccounts[0]._id });
                    }
                    if (val === "credit_card_bill" && !form.getFieldValue("creditCardId") && creditCards.length > 0) {
                      form.setFieldsValue({ creditCardId: creditCards[0]._id });
                    }
                  }}
                >
                  {Object.entries(CATEGORY_CONFIG).map(([key, cfg]) => (
                    <Option key={key} value={key}>
                      <Space>{cfg.icon} <span>{cfg.label}</span></Space>
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="paymentSource" label="Debit From / Paid From" rules={[{ required: true }]}>
                <Select
                  placeholder="Select source"
                  style={{ height: 42 }}
                  onChange={(val) => {
                    setSelectedPaymentSource(val);
                    if (val === "cc_loan" && !form.getFieldValue("ccLoanId") && ccLoanAccounts.length > 0) {
                      form.setFieldsValue({ ccLoanId: ccLoanAccounts[0]._id });
                    }
                    if (val === "credit_card" && !form.getFieldValue("creditCardId") && creditCards.length > 0) {
                      form.setFieldsValue({ creditCardId: creditCards[0]._id });
                    }
                  }}
                >
                  {Object.entries(SOURCE_CONFIG).map(([key, cfg]) => (
                    <Option key={key} value={key}>
                      <Space>{cfg.icon} <span>{cfg.label}</span></Space>
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <div style={{ marginTop: -8, marginBottom: 12 }}>
            <Text style={{ fontSize: 11, color: selectedPaymentSource === "home_cash" ? "#10b981" : selectedPaymentSource === "bank_account" ? "#6366f1" : selectedPaymentSource === "cc_loan" ? "#0d7377" : "#ef4444", fontWeight: 600 }}>
              {selectedPaymentSource === "home_cash" && "💵 Deducts from Home Cash"}
              {selectedPaymentSource === "bank_account" && "🏦 Deducts from Bank Account"}
              {selectedPaymentSource === "credit_card" && "💳 Deducts from Credit Card"}
              {selectedPaymentSource === "cc_loan" && "🏦 Withdraws from CC Loan Account"}
            </Text>
          </div>

          {/* CC Loan Account Selector — shown when paymentSource is cc_loan or category is cc_loan / cc_loan_repayment */}
          {(selectedPaymentSource === "cc_loan" || selectedCategory === "cc_loan" || selectedCategory === "cc_loan_repayment") && (
            <Form.Item name="ccLoanId" label="Select CC Loan Account" rules={[{ required: true, message: "Please select a CC Loan account" }]}>
              <Select placeholder="Choose CC Loan account" style={{ height: 42 }}>
                {ccLoanAccounts.map((acc) => (
                  <Option key={acc._id} value={acc._id}>
                    <Space>
                      <BankOutlined />
                      <span>{acc.accountName} — {acc.bankName} ({acc.accountNumber})</span>
                    </Space>
                  </Option>
                ))}
              </Select>
            </Form.Item>
          )}

          {/* Credit Card Selector — shown when paymentSource is credit_card or category is credit_card_bill */}
          {(selectedPaymentSource === "credit_card" || selectedCategory === "credit_card_bill") && (
            <Form.Item name="creditCardId" label="Select Credit Card" rules={[{ required: true, message: "Please select a Credit Card" }]}>
              <Select placeholder="Choose Credit Card" style={{ height: 42 }}>
                {creditCards.map((card) => (
                  <Option key={card._id} value={card._id}>
                    <Space>
                      <CreditCardOutlined />
                      <span>{card.cardName} •••• {card.last4Digits}</span>
                    </Space>
                  </Option>
                ))}
              </Select>
            </Form.Item>
          )}

          <Row gutter={16}>
            <Col span={24}>
              <Form.Item name="date" label="Expense Date" rules={[{ required: true }]}>
                <DatePicker style={{ width: "100%", height: 42, borderRadius: 10 }} format="YYYY-MM-DD" />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="notes" label="Notes (Optional)">
            <Input.TextArea rows={2} placeholder="Any additional payment details..." style={{ borderRadius: 10 }} />
          </Form.Item>
        </Form>
      </Modal>

      {/* ─── HOME INTAKE OPENING BALANCE MODAL ─── */}
      <Modal
        title={
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, background: "#fce7f3", color: "#ec4899", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>
              <HomeOutlined />
            </div>
            <div>
              <span style={{ fontWeight: 700, fontSize: 16 }}>Home Intake Opening Balance</span>
              <span style={{ display: "block", fontSize: 11, color: "#64748b", fontWeight: 400 }}>
                Reconcile & start tracking fresh from a cutoff date
              </span>
            </div>
          </div>
        }
        open={openingBalanceModalOpen}
        onCancel={() => setOpeningBalanceModalOpen(false)}
        onOk={handleSaveOpeningBalance}
        confirmLoading={savingOpeningBalance}
        okText="Save & Reconcile"
        cancelText="Cancel"
        destroyOnClose
        centered
        width={480}
      >
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "10px 14px", margin: "16px 0" }}>
          <Text style={{ fontSize: 12, color: "#166534" }}>
            💡 <b>Opening Balance</b>: Set your home cash & bank balance as a starting point. All intake and expenses after this date will be tracked from this baseline.
          </Text>
        </div>

        <Form
          form={openingBalanceForm}
          layout="vertical"
          initialValues={{
            cashOpeningBalance: 0,
            bankOpeningBalance: 0,
            effectiveDate: dayjs(),
            notes: "",
          }}
        >
          <Row gutter={16}>
            <Col span={24}>
              <Form.Item
                name="effectiveDate"
                label={<span style={{ fontWeight: 600, fontSize: 13 }}>Effective Cutoff Date</span>}
                rules={[{ required: true, message: "Please select effective date" }]}
              >
                <DatePicker format="DD MMM YYYY" style={{ width: "100%", height: 40, borderRadius: 8 }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="cashOpeningBalance"
                label={<span style={{ fontWeight: 600, fontSize: 13 }}>💵 Home Cash Base (₹)</span>}
                rules={[{ required: true, message: "Please enter cash opening balance" }]}
              >
                <InputNumber
                  style={{ width: "100%", height: 40, borderRadius: 8, fontSize: 15, fontWeight: 700 }}
                  prefix="₹"
                  placeholder="0"
                  min={0}
                  precision={0}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="bankOpeningBalance"
                label={<span style={{ fontWeight: 600, fontSize: 13 }}>🏦 Home Bank Base (₹)</span>}
                rules={[{ required: true, message: "Please enter bank opening balance" }]}
              >
                <InputNumber
                  style={{ width: "100%", height: 40, borderRadius: 8, fontSize: 15, fontWeight: 700 }}
                  prefix="₹"
                  placeholder="0"
                  min={0}
                  precision={0}
                />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item
                name="notes"
                label={<span style={{ fontWeight: 600, fontSize: 13 }}>Notes / Description (Optional)</span>}
              >
                <Input.TextArea
                  rows={2}
                  placeholder="e.g. Physical cash count & bank balance reconciled"
                  style={{ borderRadius: 8 }}
                />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>
  );
};

export default HomeExpensesPage;
