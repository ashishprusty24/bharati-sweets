import React, { useState, useEffect } from "react";
import {
  Card, Row, Col, Table, Button, InputNumber, Input, Select, DatePicker,
  Modal, Form, message, Typography, Space, Tag, Statistic, Empty, Popconfirm,
  Tabs, Badge, Divider, Progress
} from "antd";
import {
  PlusOutlined, DeleteOutlined, CreditCardOutlined, DollarOutlined,
  WalletOutlined, BankOutlined, CheckCircleOutlined, ClockCircleOutlined,
  EditOutlined, GiftOutlined, SearchOutlined, FilePdfOutlined
} from "@ant-design/icons";
import dayjs from "dayjs";
import api from "../../services/api";
import { exportReportPDF, formatPdfCurrency } from "../../utils/pdfExport";

const { Title, Text } = Typography;
const { Option } = Select;
const { RangePicker } = DatePicker;

const CARD_TYPE_COLORS = {
  visa: "#1a1f71",
  mastercard: "#eb001b",
  rupay: "#00796b",
  amex: "#006fcf",
};

const TXN_CATEGORY_CONFIG = {
  fuel: { label: "Fuel", color: "#f59e0b" },
  shopping: { label: "Shopping", color: "#ec4899" },
  vendor_payment: { label: "Vendor Payment", color: "#3b82f6" },
  supplier_payment: { label: "Supplier Payment", color: "#3b82f6" },
  staff_salary: { label: "Staff Salary", color: "#06b6d4" },
  utilities: { label: "Utilities / Bills", color: "#eab308" },
  personal: { label: "Personal", color: "#8b5cf6" },
  business: { label: "Business", color: "#10b981" },
  raw_materials: { label: "Raw Materials", color: "#d97706" },
  home_intake: { label: "Home Intake", color: "#ec4899" },
  other: { label: "Other", color: "#64748b" },
};

const getCategoryConfig = (cat) => {
  if (!cat) return TXN_CATEGORY_CONFIG.other;
  const key = String(cat).toLowerCase();
  return TXN_CATEGORY_CONFIG[key] || {
    label: key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    color: "#64748b",
  };
};

const CreditCardPage = () => {
  const [cards, setCards] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  
  // Card Modal
  const [cardModalVisible, setCardModalVisible] = useState(false);
  const [editingCard, setEditingCard] = useState(null);
  const [cardForm] = Form.useForm();

  // Transaction Modal
  const [txnModalVisible, setTxnModalVisible] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState(null);
  const [txnForm] = Form.useForm();

  // Bill Payment Modal
  const [billModalVisible, setBillModalVisible] = useState(false);
  const [billCardId, setBillCardId] = useState(null);
  const [billPaidFrom, setBillPaidFrom] = useState("home_cash");
  const [ccLoans, setCcLoans] = useState([]);
  const [billForm] = Form.useForm();

  // Cashback Modal
  const [cashbackModalVisible, setCashbackModalVisible] = useState(false);
  const [cashbackCardId, setCashbackCardId] = useState(null);
  const [cashbackForm] = Form.useForm();

  // Filters
  const [searchText, setSearchText] = useState("");
  const [filterCardId, setFilterCardId] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [dateRange, setDateRange] = useState(null);
  const [detailSearch, setDetailSearch] = useState("");
  const [detailDateRange, setDetailDateRange] = useState(null);

  const fetchCards = async () => {
    setLoading(true);
    try {
      const data = await api.get("/credit-cards");
      setCards(data);
    } catch (err) {
      message.error("Failed to fetch credit cards");
    } finally {
      setLoading(false);
    }
  };

  const fetchSummary = async () => {
    try {
      const data = await api.get("/credit-cards/summary");
      setSummary(data);
    } catch (err) {
      console.error("Failed to fetch card summary", err);
    }
  };

  const fetchCcLoans = async () => {
    try {
      const data = await api.get("/cc-loans");
      setCcLoans(data || []);
    } catch (err) {
      console.error("Failed to fetch CC loans", err);
    }
  };

  useEffect(() => {
    fetchCards();
    fetchSummary();
    fetchCcLoans();
  }, []);

  // Submitting state
  const [submitting, setSubmitting] = useState(false);

  // --- Card CRUD ---
  const handleCardSubmit = async () => {
    if (submitting) return;
    try {
      const values = await cardForm.validateFields();
      setSubmitting(true);
      if (editingCard) {
        await api.put(`/credit-cards/${editingCard._id}`, values);
        message.success("Card updated");
      } else {
        await api.post("/credit-cards", values);
        message.success("Card added");
      }
      setCardModalVisible(false);
      setEditingCard(null);
      cardForm.resetFields();
      fetchCards();
      fetchSummary();
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.response?.data?.message || "Failed to save card");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCard = async (id) => {
    try {
      await api.delete(`/credit-cards/${id}`);
      message.success("Card deleted");
      fetchCards();
      fetchSummary();
    } catch (err) {
      message.error("Failed to delete card");
    }
  };

  // --- Transaction ---
  const handleTxnSubmit = async () => {
    if (submitting) return;
    try {
      const values = await txnForm.validateFields();
      setSubmitting(true);
      const payload = { ...values, date: values.date.format("YYYY-MM-DD") };
      await api.post(`/credit-cards/${selectedCardId}/transactions`, payload);
      message.success("Transaction added");
      setTxnModalVisible(false);
      txnForm.resetFields();
      fetchCards();
      fetchSummary();
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.response?.data?.message || "Failed to add transaction");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTxn = async (cardId, txnId) => {
    try {
      await api.delete(`/credit-cards/${cardId}/transactions/${txnId}`);
      message.success("Transaction deleted");
      fetchCards();
      fetchSummary();
    } catch (err) {
      message.error("Failed to delete transaction");
    }
  };

  const handleBillSubmit = async () => {
    if (submitting) return;
    try {
      const values = await billForm.validateFields();
      setSubmitting(true);
      const payload = { ...values, date: values.date.format("YYYY-MM-DD") };
      await api.post(`/credit-cards/${billCardId}/bill-payments`, payload);
      message.success("Bill payment recorded");
      setBillModalVisible(false);
      billForm.resetFields();
      fetchCards();
      fetchSummary();
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.response?.data?.message || "Failed to record bill payment");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBillPayment = async (cardId, paymentId) => {
    try {
      await api.delete(`/credit-cards/${cardId}/bill-payments/${paymentId}`);
      message.success("Bill payment deleted");
      fetchCards();
      fetchSummary();
    } catch (err) {
      message.error("Failed to delete bill payment");
    }
  };

  // --- Cashback ---
  const handleCashbackSubmit = async () => {
    if (submitting) return;
    try {
      const values = await cashbackForm.validateFields();
      setSubmitting(true);
      const payload = { ...values, date: values.date.format("YYYY-MM-DD") };
      await api.post(`/credit-cards/${cashbackCardId}/cashbacks`, payload);
      message.success("Cashback added & outstanding adjusted");
      setCashbackModalVisible(false);
      cashbackForm.resetFields();
      fetchCards();
      fetchSummary();
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.response?.data?.message || "Failed to record cashback");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCashback = async (cardId, cbId) => {
    try {
      await api.delete(`/credit-cards/${cardId}/cashbacks/${cbId}`);
      message.success("Cashback entry deleted");
      fetchCards();
      fetchSummary();
    } catch (err) {
      message.error("Failed to delete cashback entry");
    }
  };

  const openAddTxnModal = (cardId) => {
    setSelectedCardId(cardId);
    txnForm.resetFields();
    txnForm.setFieldsValue({ date: dayjs(), category: "other" });
    setTxnModalVisible(true);
  };

  const openBillModal = (cardId) => {
    setBillCardId(cardId);
    setBillPaidFrom("home_cash");
    billForm.resetFields();
    billForm.setFieldsValue({
      date: dayjs(),
      paidFrom: "home_cash",
      ccLoanId: ccLoans[0]?._id,
    });
    setBillModalVisible(true);
  };

  const openCashbackModal = (cardId) => {
    setCashbackCardId(cardId);
    cashbackForm.resetFields();
    cashbackForm.setFieldsValue({ date: dayjs(), description: "Card Cashback" });
    setCashbackModalVisible(true);
  };

  const totalOutstanding = summary?.totalOutstanding || 0;
  const totalCashback = summary?.totalCashback || 0;

  // Flatten & filter all transactions for the overview tab
  const allCardTransactions = cards.flatMap((card) =>
    (card.transactions || []).map((t) => ({
      ...t,
      cardId: card._id,
      cardName: card.cardName,
      last4Digits: card.last4Digits,
    }))
  ).sort((a, b) => new Date(b.date) - new Date(a.date));

  const filteredOverviewTxns = allCardTransactions.filter((t) => {
    if (filterCardId !== "all" && String(t.cardId) !== String(filterCardId)) return false;
    if (filterCategory !== "all" && String(t.category || "other").toLowerCase() !== filterCategory) return false;
    if (dateRange && dateRange[0] && dateRange[1]) {
      const d = dayjs(t.date);
      if (d.isBefore(dateRange[0], "day") || d.isAfter(dateRange[1], "day")) return false;
    }
    if (searchText.trim()) {
      const q = searchText.toLowerCase();
      return (
        (t.description || "").toLowerCase().includes(q) ||
        (t.notes || "").toLowerCase().includes(q) ||
        (t.cardName || "").toLowerCase().includes(q) ||
        (t.category || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  // --- OVERVIEW TAB ---
  const renderOverview = () => (
    <>
      {/* Summary Cards */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} md={6}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #ef4444", background: "#ffffff", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
            <Statistic
              title={<Text type="secondary" style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase" }}>Total Outstanding</Text>}
              value={totalOutstanding}
              prefix="₹"
              valueStyle={{ color: "#ef4444", fontWeight: 700, fontSize: 24 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #3b82f6", background: "#ffffff", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
            <Statistic
              title={<Text type="secondary" style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase" }}>Total Cards</Text>}
              value={cards.length}
              valueStyle={{ color: "#3b82f6", fontWeight: 700, fontSize: 24 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #10b981", background: "#ffffff", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
            <Statistic
              title={<Text type="secondary" style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase" }}>Total Bills Paid</Text>}
              value={summary?.cards?.reduce((s, c) => s + (c.totalBillPayments || 0), 0) || 0}
              prefix="₹"
              valueStyle={{ color: "#10b981", fontWeight: 700, fontSize: 24 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #f59e0b", background: "#ffffff", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
            <Statistic
              title={<Text type="secondary" style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase" }}>Total Cashback</Text>}
              value={totalCashback}
              prefix="₹"
              valueStyle={{ color: "#d97706", fontWeight: 700, fontSize: 24 }}
            />
          </Card>
        </Col>
      </Row>

      {/* Card Grid */}
      <Row gutter={[20, 20]} style={{ marginBottom: 28 }}>
        {cards.length === 0 && (
          <Col span={24}>
            <Card bordered={false} style={{ borderRadius: 16, textAlign: "center", padding: "40px 0", background: "#ffffff" }}>
              <Empty description="No credit cards added yet" />
              <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditingCard(null); cardForm.resetFields(); cardForm.setFieldsValue({ cardType: "visa" }); setCardModalVisible(true); }} style={{ marginTop: 16, borderRadius: 8 }}>
                Add Your First Card
              </Button>
            </Card>
          </Col>
        )}
        {cards.map((card) => {
          const outstanding = card.currentOutstanding || 0;
          const limit = card.creditLimit || 1;
          const utilization = Math.min((outstanding / limit) * 100, 100);
          const unsettled = card.transactions?.filter((t) => !t.isSettled).length || 0;
          const cardColor = CARD_TYPE_COLORS[card.cardType] || "#1a1f71";

          return (
            <Col xs={24} sm={12} lg={8} key={card._id}>
              <Card
                bordered={false}
                style={{
                  borderRadius: 20,
                  background: `linear-gradient(135deg, ${cardColor} 0%, ${cardColor}dd 60%, ${cardColor}aa 100%)`,
                  color: "white",
                  minHeight: 240,
                  position: "relative",
                  overflow: "hidden",
                }}
                bodyStyle={{ padding: "24px" }}
              >
                {/* Decorative circles */}
                <div style={{ position: "absolute", right: -30, top: -30, width: 120, height: 120, borderRadius: "50%", background: "rgba(255,255,255,0.08)" }} />
                <div style={{ position: "absolute", right: 30, bottom: -20, width: 80, height: 80, borderRadius: "50%", background: "rgba(255,255,255,0.05)" }} />

                <div style={{ position: "relative", zIndex: 1 }}>
                  {/* Header */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                    <div>
                      <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: 1 }}>
                        {card.cardType?.toUpperCase()}
                      </Text>
                      <Title level={4} style={{ margin: 0, color: "white", fontWeight: 700 }}>{card.cardName}</Title>
                    </div>
                    <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 16, fontWeight: 600, fontFamily: "monospace" }}>
                      •••• {card.last4Digits}
                    </Text>
                  </div>

                  {/* Outstanding */}
                  <div style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 8 }}>
                    <div>
                      <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 11, fontWeight: 600 }}>Outstanding</Text>
                      <Title level={3} style={{ margin: 0, color: "white" }}>₹{outstanding.toLocaleString("en-IN")}</Title>
                    </div>
                    {(card.totalCashback || 0) > 0 && (
                      <Tag style={{ background: "rgba(251, 191, 36, 0.2)", border: "1px solid rgba(251, 191, 36, 0.5)", color: "#fde68a", borderRadius: 8, margin: 0, fontWeight: 600, fontSize: 11 }}>
                        🎁 Cashback: ₹{Number(card.totalCashback).toLocaleString("en-IN")}
                      </Tag>
                    )}
                  </div>

                  {/* Utilization */}
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 10 }}>Limit: ₹{Number(card.creditLimit || 0).toLocaleString("en-IN")}</Text>
                      <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 10 }}>{utilization.toFixed(0)}% used</Text>
                    </div>
                    <Progress percent={utilization} showInfo={false} strokeColor="#ffffff" trailColor="rgba(255,255,255,0.15)" size="small" />
                  </div>

                  {/* Actions */}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Button size="small" type="primary" ghost style={{ borderColor: "rgba(255,255,255,0.4)", color: "white", borderRadius: 6, fontSize: 11 }}
                      onClick={() => {
                        setEditingCard(card);
                        cardForm.setFieldsValue({
                          cardName: card.cardName,
                          last4Digits: card.last4Digits,
                          cardType: card.cardType,
                          creditLimit: card.creditLimit,
                        });
                        setCardModalVisible(true);
                      }}>
                      <EditOutlined /> Edit
                    </Button>
                    <Button size="small" type="primary" ghost style={{ borderColor: "rgba(255,255,255,0.4)", color: "white", borderRadius: 6, fontSize: 11 }}
                      onClick={() => openAddTxnModal(card._id)}>
                      + Transaction
                    </Button>
                    <Button size="small" type="primary" ghost style={{ borderColor: "rgba(255,255,255,0.4)", color: "white", borderRadius: 6, fontSize: 11 }}
                      onClick={() => openBillModal(card._id)}>
                      Pay Bill
                    </Button>
                    <Button size="small" type="primary" ghost style={{ borderColor: "rgba(251,191,36,0.5)", color: "#fde68a", borderRadius: 6, fontSize: 11 }}
                      onClick={() => openCashbackModal(card._id)}>
                      + Cashback
                    </Button>
                    <Badge count={unsettled} size="small" offset={[-2, 0]}>
                      <Button size="small" type="primary" ghost style={{ borderColor: "rgba(255,255,255,0.4)", color: "white", borderRadius: 6, fontSize: 11 }}
                        onClick={() => setActiveTab(card._id)}>
                        Transactions
                      </Button>
                    </Badge>
                    <Popconfirm title="Delete this card?" description="This will remove all transactions too." onConfirm={() => handleDeleteCard(card._id)} okText="Delete" okButtonProps={{ danger: true }}>
                      <Button size="small" type="primary" ghost danger style={{ borderColor: "rgba(255,100,100,0.5)", borderRadius: 6, fontSize: 11 }}>
                        <DeleteOutlined /> Delete
                      </Button>
                    </Popconfirm>
                  </div>
                </div>
              </Card>
            </Col>
          );
        })}
      </Row>

      {/* Overview Recent Transactions */}
      {cards.length > 0 && (
        <Card
          bordered={false}
          style={{ borderRadius: 16, background: "#ffffff", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
          title={
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <Title level={5} style={{ margin: 0, fontWeight: 700 }}>
                💳 All Credit Card Transactions ({filteredOverviewTxns.length})
              </Title>
              <Text type="secondary" style={{ fontSize: 12 }}>Showing reasons & details for all card expenses</Text>
            </div>
          }
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16, alignItems: "center" }}>
            <Input
              placeholder="Search description, card, notes..."
              prefix={<SearchOutlined style={{ color: "#94a3b8" }} />}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              allowClear
              style={{ width: 240, maxWidth: "100%", borderRadius: 8 }}
            />
            <Select value={filterCardId} onChange={setFilterCardId} style={{ minWidth: 160 }}>
              <Option value="all">All Cards</Option>
              {cards.map((c) => (
                <Option key={c._id} value={c._id}>{c.cardName} ({c.last4Digits})</Option>
              ))}
            </Select>
            <Select value={filterCategory} onChange={setFilterCategory} style={{ minWidth: 150 }}>
              <Option value="all">All Categories</Option>
              {Object.entries(TXN_CATEGORY_CONFIG).map(([k, cfg]) => (
                <Option key={k} value={k}>{cfg.label}</Option>
              ))}
            </Select>
            <RangePicker
              value={dateRange}
              onChange={setDateRange}
              format="DD MMM YY"
              style={{ borderRadius: 8 }}
            />
            {(searchText || filterCardId !== "all" || filterCategory !== "all" || dateRange) && (
              <Button size="small" onClick={() => { setSearchText(""); setFilterCardId("all"); setFilterCategory("all"); setDateRange(null); }}>
                Clear
              </Button>
            )}
          </div>
          <div className="responsive-table-container">
            <Table
              dataSource={filteredOverviewTxns}
              rowKey="_id"
              size="middle"
              scroll={{ x: 880 }}
              pagination={{ pageSize: 10 }}
              locale={{ emptyText: <Empty description="No credit card transactions yet" /> }}
              columns={[
                {
                  title: "Date",
                  dataIndex: "date",
                  width: 110,
                  render: (d) => <span style={{ whiteSpace: "nowrap" }}>{dayjs(d).format("DD MMM YY")}</span>,
                  sorter: (a, b) => new Date(a.date) - new Date(b.date),
                },
                {
                  title: "Card",
                  dataIndex: "cardName",
                  width: 170,
                  render: (name, rec) => (
                    <div style={{ whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 6 }}>
                      <CreditCardOutlined style={{ color: "#6366f1", flexShrink: 0 }} />
                      <Text strong style={{ fontSize: 13, whiteSpace: "nowrap" }}>{name}</Text>
                      <Text type="secondary" style={{ fontSize: 11, whiteSpace: "nowrap" }}>({rec.last4Digits})</Text>
                    </div>
                  ),
                },
                {
                  title: "Description",
                  dataIndex: "description",
                  width: 180,
                  render: (text) => <Text strong style={{ color: "#1e293b", fontSize: 13.5 }}>{text || "Card Expense"}</Text>,
                },
                {
                  title: "Notes / Details",
                  dataIndex: "notes",
                  width: 180,
                  render: (notes) => notes ? (
                    <Text style={{ fontSize: 12.5, color: "#475569" }}>
                      📝 {notes}
                    </Text>
                  ) : (
                    <Text type="secondary" style={{ fontSize: 12 }}>—</Text>
                  ),
                },
                {
                  title: "Category",
                  dataIndex: "category",
                  width: 140,
                  render: (cat) => {
                    const cfg = getCategoryConfig(cat);
                    return <Tag color={cfg.color} style={{ margin: 0, whiteSpace: "nowrap" }}>{cfg.label}</Tag>;
                  },
                },
                {
                  title: "Amount",
                  dataIndex: "amount",
                  width: 120,
                  align: "right",
                  render: (amt) => <Text strong style={{ fontSize: 14, whiteSpace: "nowrap" }}>₹{Number(amt).toLocaleString("en-IN")}</Text>,
                  sorter: (a, b) => a.amount - b.amount,
                },
                {
                  title: "Status",
                  dataIndex: "isSettled",
                  width: 110,
                  render: (settled) => settled
                    ? <Tag icon={<CheckCircleOutlined />} color="success" style={{ margin: 0, whiteSpace: "nowrap" }}>Settled</Tag>
                    : <Tag icon={<ClockCircleOutlined />} color="warning" style={{ margin: 0, whiteSpace: "nowrap" }}>Pending</Tag>,
                },
              ]}
            />
          </div>
        </Card>
      )}
    </>
  );

  // --- CARD DETAIL TAB ---
  const renderCardDetail = (card) => {
    if (!card) return null;

    const txnColumns = [
      {
        title: "Date",
        dataIndex: "date",
        width: 110,
        render: (d) => dayjs(d).format("DD MMM YY"),
        sorter: (a, b) => new Date(a.date) - new Date(b.date),
      },
      {
        title: "Description",
        dataIndex: "description",
        render: (text) => <Text strong style={{ color: "#1e293b", fontSize: 13.5 }}>{text || "Card Expense"}</Text>,
      },
      {
        title: "Notes / Details",
        dataIndex: "notes",
        render: (notes) => notes ? (
          <Text style={{ fontSize: 12.5, color: "#475569" }}>
            📝 {notes}
          </Text>
        ) : (
          <Text type="secondary" style={{ fontSize: 12 }}>—</Text>
        ),
      },
      {
        title: "Category",
        dataIndex: "category",
        width: 150,
        render: (cat) => {
          const cfg = getCategoryConfig(cat);
          return <Tag color={cfg.color} style={{ borderRadius: 6, fontWeight: 500 }}>{cfg.label}</Tag>;
        },
      },
      {
        title: "Amount",
        dataIndex: "amount",
        width: 130,
        align: "right",
        render: (amt) => <Text strong style={{ fontSize: 14, color: "#ef4444" }}>₹{Number(amt).toLocaleString("en-IN")}</Text>,
        sorter: (a, b) => a.amount - b.amount,
      },
      {
        title: "Status",
        dataIndex: "isSettled",
        width: 110,
        render: (settled) => settled
          ? <Tag icon={<CheckCircleOutlined />} color="success" style={{ borderRadius: 6 }}>Settled</Tag>
          : <Tag icon={<ClockCircleOutlined />} color="warning" style={{ borderRadius: 6 }}>Pending</Tag>,
      },
      {
        title: "",
        width: 50,
        render: (_, record) => (
          <Popconfirm title="Delete?" onConfirm={() => handleDeleteTxn(card._id, record._id)}>
            <Button type="text" danger icon={<DeleteOutlined />} size="small" />
          </Popconfirm>
        ),
      },
    ];

    const billColumns = [
      {
        title: "Date",
        dataIndex: "date",
        width: 110,
        render: (d) => dayjs(d).format("DD MMM YY"),
      },
      {
        title: "Amount",
        dataIndex: "amount",
        width: 130,
        render: (amt) => <Text strong style={{ color: "#10b981" }}>₹{Number(amt).toLocaleString("en-IN")}</Text>,
      },
      {
        title: "Paid From",
        dataIndex: "paidFrom",
        width: 150,
        render: (src) => {
          const map = {
            home_cash: { color: "#10b981", label: "🏠 Home Cash" },
            bank_account: { color: "#6366f1", label: "🏦 Bank Account" },
            cc_loan: { color: "#0d7377", label: "🏦 CC Loan" },
          };
          const cfg = map[src] || map.bank_account;
          return <Tag color={cfg.color}>{cfg.label}</Tag>;
        },
      },
      {
        title: "Notes",
        dataIndex: "notes",
        ellipsis: true,
      },
      {
        title: "",
        width: 50,
        render: (_, record) => (
          <Popconfirm title="Delete this bill payment?" onConfirm={() => handleDeleteBillPayment(card._id, record._id)}>
            <Button type="text" danger icon={<DeleteOutlined />} size="small" />
          </Popconfirm>
        ),
      },
    ];

    const matchesDetailFilter = (item) => {
      if (detailDateRange && detailDateRange[0] && detailDateRange[1]) {
        const d = dayjs(item.date);
        if (d.isBefore(detailDateRange[0], "day") || d.isAfter(detailDateRange[1], "day")) return false;
      }
      if (detailSearch.trim()) {
        const q = detailSearch.toLowerCase();
        return (
          (item.description || "").toLowerCase().includes(q) ||
          (item.notes || "").toLowerCase().includes(q) ||
          (item.category || "").toLowerCase().includes(q) ||
          (item.paidFrom || "").toLowerCase().includes(q)
        );
      }
      return true;
    };

    const sortedTxns = [...(card.transactions || [])].filter(matchesDetailFilter).sort((a, b) => new Date(b.date) - new Date(a.date));
    const sortedBills = [...(card.billPayments || [])].filter(matchesDetailFilter).sort((a, b) => new Date(b.date) - new Date(a.date));
    const sortedCashbacks = [...(card.cashbacks || [])].filter(matchesDetailFilter).sort((a, b) => new Date(b.date) - new Date(a.date));

    const cashbackColumns = [
      {
        title: "Date",
        dataIndex: "date",
        width: 110,
        render: (d) => dayjs(d).format("DD MMM YY"),
      },
      {
        title: "Description",
        dataIndex: "description",
        render: (text) => <Text strong style={{ color: "#1e293b" }}>{text || "Cashback Credit"}</Text>,
      },
      {
        title: "Amount",
        dataIndex: "amount",
        width: 130,
        render: (amt) => <Text strong style={{ color: "#d97706" }}>+₹{Number(amt).toLocaleString("en-IN")}</Text>,
      },
      {
        title: "Status",
        dataIndex: "isApplied",
        width: 120,
        render: (applied) => applied
          ? <Tag color="success">Applied to Bill</Tag>
          : <Tag color="gold">Active Credit</Tag>,
      },
      {
        title: "Notes",
        dataIndex: "notes",
        ellipsis: true,
      },
      {
        title: "",
        width: 50,
        render: (_, record) => (
          <Popconfirm title="Delete this cashback entry?" onConfirm={() => handleDeleteCashback(card._id, record._id)}>
            <Button type="text" danger icon={<DeleteOutlined />} size="small" />
          </Popconfirm>
        ),
      },
    ];

    return (
      <>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              {card.cardName} <Text type="secondary" style={{ fontFamily: "monospace" }}>•••• {card.last4Digits}</Text>
            </Title>
            <Space size={16} wrap>
              <Text type="secondary">Outstanding: <Text strong style={{ color: "#ef4444" }}>₹{(card.currentOutstanding || 0).toLocaleString("en-IN")}</Text></Text>
              <Text type="secondary">Total Cashback: <Text strong style={{ color: "#d97706" }}>₹{(card.totalCashback || 0).toLocaleString("en-IN")}</Text></Text>
            </Space>
          </div>
          <Space wrap>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => openAddTxnModal(card._id)} style={{ borderRadius: 8 }}>
              Add Transaction
            </Button>
            <Button icon={<DollarOutlined />} onClick={() => openBillModal(card._id)} style={{ borderRadius: 8 }}>
              Pay Bill
            </Button>
            <Button icon={<GiftOutlined />} onClick={() => openCashbackModal(card._id)} style={{ borderRadius: 8, color: "#b45309", borderColor: "#fcd34d", background: "#fffbeb" }}>
              Add Cashback
            </Button>
          </Space>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16, alignItems: "center" }}>
          <Input
            placeholder="Search card transactions, bills, cashbacks..."
            prefix={<SearchOutlined style={{ color: "#94a3b8" }} />}
            value={detailSearch}
            onChange={(e) => setDetailSearch(e.target.value)}
            allowClear
            style={{ width: 260, maxWidth: "100%", borderRadius: 8 }}
          />
          <RangePicker
            value={detailDateRange}
            onChange={setDetailDateRange}
            format="DD MMM YY"
            style={{ borderRadius: 8 }}
          />
          {(detailSearch || detailDateRange) && (
            <Button size="small" onClick={() => { setDetailSearch(""); setDetailDateRange(null); }}>
              Clear
            </Button>
          )}
        </div>

        <Card bordered={false} style={{ borderRadius: 16, marginBottom: 20 }}
          title={<Title level={5} style={{ margin: 0 }}>Transactions ({sortedTxns.length})</Title>}>
          <div className="responsive-table-container">
            <Table dataSource={sortedTxns} columns={txnColumns} rowKey="_id" size="small"
              scroll={{ x: 750 }}
              pagination={{ pageSize: 10 }} locale={{ emptyText: <Empty description="No transactions" /> }} />
          </div>
        </Card>

        <Card bordered={false} className="glass-card" style={{ borderRadius: 16, marginBottom: 20 }}
          title={<Title level={5} style={{ margin: 0 }}>Bill Payments ({sortedBills.length})</Title>}>
          <div className="responsive-table-container">
            <Table dataSource={sortedBills} columns={billColumns} rowKey="_id" size="small"
              scroll={{ x: 600 }}
              pagination={{ pageSize: 10 }} locale={{ emptyText: <Empty description="No bill payments" /> }} />
          </div>
        </Card>

        <Card bordered={false} style={{ borderRadius: 16 }}
          title={<Title level={5} style={{ margin: 0 }}>🎁 Cashbacks & Rewards ({sortedCashbacks.length})</Title>}>
          <div className="responsive-table-container">
            <Table dataSource={sortedCashbacks} columns={cashbackColumns} rowKey="_id" size="small"
              scroll={{ x: 600 }}
              pagination={{ pageSize: 10 }} locale={{ emptyText: <Empty description="No cashback entries recorded" /> }} />
          </div>
        </Card>
      </>
    );
  };

  // Build tabs
  const tabItems = [
    {
      key: "overview",
      label: <Space><CreditCardOutlined /> Overview</Space>,
      children: renderOverview(),
    },
    ...cards.map((card) => ({
      key: card._id,
      label: (
        <Space>
          <span>{card.cardName}</span>
          {(card.currentOutstanding > 0) && (
            <Badge count={`₹${(card.currentOutstanding || 0).toLocaleString("en-IN")}`} style={{ backgroundColor: "#ef4444", fontSize: 10 }} />
          )}
        </Space>
      ),
      children: renderCardDetail(card),
    })),
  ];

  const handleDownloadPDF = () => {
    const selectedCard = activeTab !== "overview" ? cards.find((c) => c._id === activeTab) : null;
    if (selectedCard) {
      const txns = [...(selectedCard.transactions || [])].sort((a, b) => new Date(b.date) - new Date(a.date));
      const bills = [...(selectedCard.billPayments || [])].sort((a, b) => new Date(b.date) - new Date(a.date));
      const cashbacks = [...(selectedCard.cashbacks || [])].sort((a, b) => new Date(b.date) - new Date(a.date));

      exportReportPDF({
        title: `Credit Card Statement - ${selectedCard.cardName}`,
        subtitle: `Card **** ${selectedCard.last4Digits} (${(selectedCard.cardType || "").toUpperCase()})`,
        filename: `credit-card-${(selectedCard.cardName || "statement").toLowerCase().replace(/\s+/g, "-")}-${dayjs().format("YYYY-MM-DD")}.pdf`,
        summaryItems: [
          { label: "Current Outstanding", value: formatPdfCurrency(selectedCard.currentOutstanding || 0) },
          { label: "Credit Limit", value: formatPdfCurrency(selectedCard.creditLimit || 0) },
          { label: "Total Cashback", value: formatPdfCurrency(selectedCard.totalCashback || 0) },
          { label: "Transactions", value: String(txns.length) },
          { label: "Bill Payments", value: String(bills.length) },
        ],
        sections: [
          {
            heading: "Card Transactions",
            columns: [
              { key: "date", label: "Date", width: 72 },
              { key: "description", label: "Description", width: 175 },
              { key: "category", label: "Category", width: 105 },
              { key: "status", label: "Status", width: 70 },
              { key: "amount", label: "Amount", width: 85, align: "right" },
              { key: "notes", label: "Notes", width: 68 },
            ],
            rows: txns.map((t) => ({
              date: dayjs(t.date).format("DD MMM YYYY"),
              description: t.description || "Card Expense",
              category: getCategoryConfig(t.category).label,
              status: t.isSettled ? "Settled" : "Pending",
              amount: formatPdfCurrency(t.amount || 0),
              notes: t.notes || "-",
            })),
            emptyText: "No transactions recorded for this card.",
          },
          {
            heading: "Bill Payments",
            columns: [
              { key: "date", label: "Date", width: 95 },
              { key: "paidFrom", label: "Paid From", width: 150 },
              { key: "amount", label: "Amount", width: 120, align: "right" },
              { key: "notes", label: "Notes", width: 210 },
            ],
            rows: bills.map((b) => ({
              date: dayjs(b.date).format("DD MMM YYYY"),
              paidFrom:
                b.paidFrom === "home_cash"
                  ? "Home Cash"
                  : b.paidFrom === "cc_loan"
                  ? "CC Loan"
                  : "Bank Account",
              amount: formatPdfCurrency(b.amount || 0),
              notes: b.notes || "-",
            })),
            emptyText: "No bill payments recorded.",
          },
          {
            heading: "Cashbacks & Rewards",
            columns: [
              { key: "date", label: "Date", width: 95 },
              { key: "description", label: "Description", width: 170 },
              { key: "status", label: "Status", width: 110 },
              { key: "amount", label: "Amount", width: 100, align: "right" },
              { key: "notes", label: "Notes", width: 100 },
            ],
            rows: cashbacks.map((cb) => ({
              date: dayjs(cb.date).format("DD MMM YYYY"),
              description: cb.description || "Card Cashback",
              status: cb.isApplied ? "Applied to Bill" : "Active Credit",
              amount: formatPdfCurrency(cb.amount || 0),
              notes: cb.notes || "-",
            })),
            emptyText: "No cashback entries recorded.",
          },
        ],
      });
      return;
    }

    const totalLimit = cards.reduce((s, c) => s + (Number(c.creditLimit) || 0), 0);
    exportReportPDF({
      title: "Credit Cards Overview Report",
      subtitle: `Active Cards: ${cards.length} | Filtered Transactions: ${filteredOverviewTxns.length}`,
      filename: `credit-cards-overview-${dayjs().format("YYYY-MM-DD")}.pdf`,
      summaryItems: [
        { label: "Total Outstanding", value: formatPdfCurrency(totalOutstanding) },
        { label: "Combined Limit", value: formatPdfCurrency(totalLimit) },
        { label: "Total Cashback", value: formatPdfCurrency(totalCashback) },
        { label: "Total Cards", value: String(cards.length) },
        { label: "Shown Transactions", value: String(filteredOverviewTxns.length) },
      ],
      sections: [
        {
          heading: "Cards Summary",
          columns: [
            { key: "cardName", label: "Card Name", width: 155 },
            { key: "digits", label: "Last 4", width: 65 },
            { key: "type", label: "Network", width: 75 },
            { key: "outstanding", label: "Outstanding", width: 100, align: "right" },
            { key: "limit", label: "Credit Limit", width: 95, align: "right" },
            { key: "cashback", label: "Cashback", width: 85, align: "right" },
          ],
          rows: cards.map((c) => ({
            cardName: c.cardName || "-",
            digits: c.last4Digits ? `**** ${c.last4Digits}` : "-",
            type: (c.cardType || "").toUpperCase() || "-",
            outstanding: formatPdfCurrency(c.currentOutstanding || 0),
            limit: formatPdfCurrency(c.creditLimit || 0),
            cashback: formatPdfCurrency(c.totalCashback || 0),
          })),
          emptyText: "No credit cards added yet.",
        },
        {
          heading: "Transactions Ledger",
          columns: [
            { key: "date", label: "Date", width: 72 },
            { key: "cardName", label: "Card", width: 115 },
            { key: "description", label: "Description", width: 145 },
            { key: "category", label: "Category", width: 95 },
            { key: "status", label: "Status", width: 68 },
            { key: "amount", label: "Amount", width: 80, align: "right" },
          ],
          rows: filteredOverviewTxns.map((t) => ({
            date: dayjs(t.date).format("DD MMM YYYY"),
            cardName: `${t.cardName || "-"} (${t.last4Digits || ""})`,
            description: t.description || "Card Expense",
            category: getCategoryConfig(t.category).label,
            status: t.isSettled ? "Settled" : "Pending",
            amount: formatPdfCurrency(t.amount || 0),
          })),
          footerText: `Transactions Shown: ${filteredOverviewTxns.length} | Total Shown Spend: ${formatPdfCurrency(
            filteredOverviewTxns.reduce((s, t) => s + (Number(t.amount) || 0), 0)
          )}`,
          emptyText: "No transactions match the current filter.",
        },
      ],
    });
  };

  return (
    <div style={{ padding: "0 8px" }}>
      {/* HEADER */}
      <div className="page-header-container" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "16px", marginBottom: "24px" }}>
        <div>
          <Title level={2} style={{ margin: 0, fontWeight: 700, fontSize: "1.5rem" }}>
            <CreditCardOutlined style={{ marginRight: 10, color: "#6366f1" }} />
            Credit Cards
          </Title>
          <Text type="secondary" style={{ fontSize: "12px" }}>Track spending across all cards. Bill payments debit from Home/Bank, not daily sales.</Text>
        </div>
        <Space wrap>
          <Button
            size="large"
            icon={<FilePdfOutlined />}
            onClick={handleDownloadPDF}
            style={{ borderRadius: 10, height: 45, fontWeight: 600, borderColor: "#4a151b", color: "#4a151b" }}
          >
            Download PDF
          </Button>
          <Button
            type="primary"
            size="large"
            icon={<PlusOutlined />}
            onClick={() => { setEditingCard(null); cardForm.resetFields(); cardForm.setFieldsValue({ cardType: "visa" }); setCardModalVisible(true); }}
            style={{ borderRadius: 10, height: 45, padding: "0 24px" }}
          >
            Add Card
          </Button>
        </Space>
      </div>

      {/* TABS */}
      <Card bordered={false} style={{ borderRadius: 20, background: "#ffffff", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
        <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} />
      </Card>

      {/* --- MODALS --- */}

      {/* Add/Edit Card Modal */}
      <Modal
        title={editingCard ? "Edit Credit Card" : "Add Credit Card"}
        open={cardModalVisible}
        onCancel={() => { setCardModalVisible(false); setEditingCard(null); }}
        onOk={handleCardSubmit}
        confirmLoading={submitting}
        okText={editingCard ? "Update" : "Add"}
        okButtonProps={{ loading: submitting, style: { background: "#4a151b", borderColor: "#4a151b" } }}
        width={480}
        destroyOnClose
      >
        <Form form={cardForm} layout="vertical" style={{ marginTop: 16 }}>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="cardName" label="Card Name" rules={[{ required: true, message: "Enter card name" }]}>
                <Input placeholder="e.g., HDFC Regalia" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="last4Digits" label="Last 4 Digits" rules={[{ required: true, message: "Enter last 4 digits" }]}>
                <Input placeholder="e.g., 4521" maxLength={4} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="cardType" label="Card Type" rules={[{ required: true }]}>
                <Select>
                  <Option value="visa">Visa</Option>
                  <Option value="mastercard">Mastercard</Option>
                  <Option value="rupay">RuPay</Option>
                  <Option value="amex">Amex</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="creditLimit" label="Credit Limit (₹)">
                <InputNumber style={{ width: "100%" }} min={0} prefix="₹" />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      {/* Add Transaction Modal */}
      <Modal
        title="Add Transaction"
        open={txnModalVisible}
        onCancel={() => setTxnModalVisible(false)}
        onOk={handleTxnSubmit}
        confirmLoading={submitting}
        okText="Add"
        okButtonProps={{ loading: submitting, style: { background: "#4a151b", borderColor: "#4a151b" } }}
        width={480}
        destroyOnClose
      >
        <Form form={txnForm} layout="vertical" style={{ marginTop: 16 }}>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="date" label="Date" rules={[{ required: true }]}>
                <DatePicker style={{ width: "100%" }} format="DD MMM YYYY" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="amount" label="Amount (₹)" rules={[{ required: true }]}>
                <InputNumber style={{ width: "100%" }} min={0} prefix="₹" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="description" label="Description" rules={[{ required: true }]}>
            <Input placeholder="e.g., Petrol at HP, Amazon order" />
          </Form.Item>
          <Form.Item name="category" label="Category" rules={[{ required: true }]}>
            <Select>
              {Object.entries(TXN_CATEGORY_CONFIG).map(([key, cfg]) => (
                <Option key={key} value={key}>{cfg.label}</Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item name="notes" label="Notes / Details (Optional)">
            <Input.TextArea rows={2} placeholder="e.g., Additional details, invoice #, or purpose..." />
          </Form.Item>
        </Form>
      </Modal>

      {/* Bill Payment Modal */}
      <Modal
        title="Record Bill Payment"
        open={billModalVisible}
        onCancel={() => setBillModalVisible(false)}
        onOk={handleBillSubmit}
        confirmLoading={submitting}
        okText="Record Payment"
        okButtonProps={{ loading: submitting, style: { background: "#4a151b", borderColor: "#4a151b" } }}
        width={480}
        destroyOnClose
      >
        <Form form={billForm} layout="vertical" style={{ marginTop: 16 }}>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="date" label="Payment Date" rules={[{ required: true }]}>
                <DatePicker style={{ width: "100%" }} format="DD MMM YYYY" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="amount" label="Amount (₹)" rules={[{ required: true }]}>
                <InputNumber style={{ width: "100%" }} min={0} prefix="₹" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="paidFrom" label="Paid From" rules={[{ required: true }]}>
            <Select
              onChange={(val) => {
                setBillPaidFrom(val);
                if (val === "cc_loan" && !billForm.getFieldValue("ccLoanId") && ccLoans.length > 0) {
                  billForm.setFieldsValue({ ccLoanId: ccLoans[0]._id });
                }
              }}
            >
              <Option value="home_cash">🏠 Home Cash</Option>
              <Option value="bank_account">🏦 Bank Account</Option>
              <Option value="cc_loan">🏦 CC Loan (Cash Credit)</Option>
            </Select>
          </Form.Item>
          {billPaidFrom === "cc_loan" && (
            <Form.Item
              name="ccLoanId"
              label="Select CC Loan Account"
              rules={[{ required: true, message: "Please select a CC Loan account" }]}
              extra="This will record a withdrawal on the selected CC Loan account and settle this card bill."
            >
              <Select placeholder="Choose CC Loan account">
                {ccLoans.map((acc) => (
                  <Option key={acc._id} value={acc._id}>
                    {acc.accountName} — {acc.bankName} (•••• {acc.accountNumber})
                  </Option>
                ))}
              </Select>
            </Form.Item>
          )}
          <Form.Item name="notes" label="Notes (Optional)">
            <Input.TextArea rows={2} placeholder="e.g., July bill payment" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Cashback Modal */}
      <Modal
        title={
          <Space>
            <GiftOutlined style={{ color: "#d97706" }} />
            <span>Add Credit Card Cashback</span>
          </Space>
        }
        open={cashbackModalVisible}
        onCancel={() => setCashbackModalVisible(false)}
        onOk={handleCashbackSubmit}
        confirmLoading={submitting}
        okText="Save Cashback"
        okButtonProps={{ loading: submitting, style: { background: "#d97706", borderColor: "#d97706" } }}
        width={480}
        destroyOnClose
      >
        <div style={{ background: "#fffbeb", border: "1px solid #fde68a", padding: "8px 12px", borderRadius: 8, marginTop: 12, marginBottom: 14 }}>
          <Text style={{ fontSize: 12, color: "#92400e" }}>
            Cashback reduces this card's outstanding balance as a statement credit without deducting Home Cash or Bank Account.
          </Text>
        </div>
        <Form form={cashbackForm} layout="vertical">
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="date" label="Cashback Date" rules={[{ required: true }]}>
                <DatePicker style={{ width: "100%" }} format="DD MMM YYYY" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="amount" label="Cashback Amount (₹)" rules={[{ required: true, message: "Enter cashback amount" }]}>
                <InputNumber style={{ width: "100%" }} min={1} prefix="₹" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="description" label="Cashback Source / Description" rules={[{ required: true }]}>
            <Input placeholder="e.g., 5% Amazon Pay Cashback, Statement Reward Credit" />
          </Form.Item>
          <Form.Item name="notes" label="Notes (Optional)">
            <Input.TextArea rows={2} placeholder="e.g., Reward points redeemed or monthly cashback" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default CreditCardPage;
