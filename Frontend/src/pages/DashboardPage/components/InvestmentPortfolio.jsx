import React, { useState, useEffect } from "react";
import { Card, Typography, Row, Col, Tag, Button, Table, Space, Progress, Tooltip, Spin, Grid, Modal, Input, InputNumber, Select, AutoComplete, DatePicker, Popconfirm, message } from "antd";
import {
  FundOutlined,
  PlusOutlined,
  ArrowRightOutlined,
  BankOutlined,
  WalletOutlined,
  HistoryOutlined,
  SafetyCertificateOutlined,
  RiseOutlined,
  CalendarOutlined,
  PieChartOutlined,
  DeleteOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import useFetch from "../../../hooks/useFetch";
import api from "../../../services/api";
import dayjs from "dayjs";

const { Title, Text } = Typography;
const { Option } = Select;
const { useBreakpoint } = Grid;

const TYPE_CONFIG = {
  SIP: { color: "cyan", bg: "#f0fdfa", text: "#0d9488", icon: "📈", label: "SIP / Mutual Fund" },
  FD: { color: "purple", bg: "#faf5ff", text: "#7e22ce", icon: "🏦", label: "Fixed Deposit" },
  "Mutual Fund": { color: "blue", bg: "#eff6ff", text: "#1d4ed8", icon: "📊", label: "Mutual Fund" },
  Gold: { color: "gold", bg: "#fffbeb", text: "#b45309", icon: "🪙", label: "Gold Savings" },
  "PPF / LIC": { color: "green", bg: "#f0fdf4", text: "#15803d", icon: "🛡️", label: "PPF / LIC" },
  Other: { color: "default", bg: "#f8fafc", text: "#475569", icon: "📋", label: "Other Asset" },
};

const DEFAULT_SIP_CATEGORIES = ["SIP", "Mutual Fund", "Gold SIP", "RD / FD", "PPF / LIC", "Other"];

const InvestmentPortfolio = ({ queryStr = "period=from_corrected" }) => {
  const screens = useBreakpoint();
  const isMobile = screens.md === false;
  const navigate = useNavigate();
  const { data, loading, refetch } = useFetch(`/dashboard/investments?${queryStr}`);

  const periodTotal = Number(data?.periodTotal || 0);
  const allTimeTotal = Number(data?.allTimeTotal || 0);
  const count = Number(data?.count || 0);
  const allTimeCount = Number(data?.allTimeCount || 0);
  const breakdownByType = data?.breakdownByType || [];
  const breakdownByMode = data?.breakdownByMode || { cash: 0, bank: 0 };
  const recentInvestments = data?.recentInvestments || [];
  const sipMonthlySummary = data?.sipMonthlySummary || [];

  const [selectedSipMonth, setSelectedSipMonth] = useState(dayjs().format("YYYY-MM"));
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitMonth, setSplitMonth] = useState(dayjs());
  const [splitPoolTotal, setSplitPoolTotal] = useState(0);
  const [splitRows, setSplitRows] = useState([{ name: "", category: "SIP", amount: null, notes: "" }]);
  const [splitNotes, setSplitNotes] = useState("");
  const [loadingSplit, setLoadingSplit] = useState(false);
  const [savingSplit, setSavingSplit] = useState(false);
  const [customCategories, setCustomCategories] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("bharati_sip_categories") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  const sipCategoryOptions = Array.from(
    new Set([
      ...DEFAULT_SIP_CATEGORIES,
      ...customCategories,
      ...splitRows.map((r) => (r.category || "").trim()).filter(Boolean),
    ])
  ).map((c) => ({ value: c, label: c }));

  useEffect(() => {
    if (sipMonthlySummary.length > 0 && !sipMonthlySummary.some((m) => m.month === selectedSipMonth)) {
      setSelectedSipMonth(sipMonthlySummary[0].month);
    }
  }, [sipMonthlySummary, selectedSipMonth]);

  const activeMonthSplit = sipMonthlySummary.find((m) => m.month === selectedSipMonth) || {
    month: selectedSipMonth,
    poolTotal: 0,
    allocatedTotal: 0,
    remainingTotal: 0,
    allocations: [],
    notes: "",
  };

  const loadMonthSplitIntoModal = async (monthDayjs) => {
    const monthStr = monthDayjs.format("YYYY-MM");
    setSplitMonth(monthDayjs);
    setLoadingSplit(true);
    try {
      const res = await api.get(`/dashboard/sip-splits?month=${monthStr}`);
      setSplitPoolTotal(Number(res?.poolTotal || 0));
      setSplitNotes(res?.notes || "");
      const existing = res?.allocations || [];
      setSplitRows(
        existing.length > 0
          ? existing.map((a) => ({
              name: a.name || "",
              category: a.category || "SIP",
              amount: Number(a.amount) || 0,
              notes: a.notes || "",
            }))
          : [{ name: "", category: "SIP", amount: null, notes: "" }]
      );
    } catch (err) {
      message.error("Failed to load monthly SIP data");
    } finally {
      setLoadingSplit(false);
    }
  };

  const openSplitModal = (monthStr = selectedSipMonth) => {
    const target = monthStr ? dayjs(`${monthStr}-01`) : dayjs();
    setSplitModalOpen(true);
    loadMonthSplitIntoModal(target);
  };

  const handleSaveSplit = async () => {
    const validRows = splitRows
      .filter((r) => r.name && r.name.trim() && Number(r.amount) > 0)
      .map((r) => ({
        ...r,
        name: r.name.trim(),
        category: (r.category || "").trim() || "SIP",
      }));
    if (validRows.length === 0) {
      message.warning("Add at least one SIP plan with a name and amount");
      return;
    }
    const newCustoms = validRows
      .map((r) => r.category)
      .filter((c) => c && !DEFAULT_SIP_CATEGORIES.includes(c));
    if (newCustoms.length > 0) {
      const merged = Array.from(new Set([...customCategories, ...newCustoms]));
      setCustomCategories(merged);
      localStorage.setItem("bharati_sip_categories", JSON.stringify(merged));
    }
    setSavingSplit(true);
    try {
      await api.post("/dashboard/sip-splits", {
        month: splitMonth.format("YYYY-MM"),
        allocations: validRows,
        notes: splitNotes,
      });
      message.success(`SIP split saved for ${splitMonth.format("MMMM YYYY")}`);
      setSelectedSipMonth(splitMonth.format("YYYY-MM"));
      setSplitModalOpen(false);
      refetch();
    } catch (err) {
      message.error(err.message || "Failed to save SIP split");
    } finally {
      setSavingSplit(false);
    }
  };

  const handleDeleteSplit = async () => {
    setSavingSplit(true);
    try {
      await api.delete(`/dashboard/sip-splits/${splitMonth.format("YYYY-MM")}`);
      message.success(`Cleared SIP split for ${splitMonth.format("MMMM YYYY")}`);
      setSplitRows([{ name: "", category: "SIP", amount: null, notes: "" }]);
      setSplitNotes("");
      setSplitModalOpen(false);
      refetch();
    } catch (err) {
      message.error(err.message || "Failed to clear SIP split");
    } finally {
      setSavingSplit(false);
    }
  };

  const modalAllocatedSum = splitRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const modalRemaining = splitPoolTotal - modalAllocatedSum;

  const fmt = (n) => Number(n || 0).toLocaleString("en-IN");

  const columns = [
    {
      title: "Date",
      dataIndex: "date",
      key: "date",
      width: 120,
      render: (val) => (
        <Space orientation="horizontal" size={4}>
          <CalendarOutlined style={{ color: "#94a3b8", fontSize: 12 }} />
          <Text strong style={{ fontSize: 13, color: "#334155", whiteSpace: "nowrap" }}>
            {val ? dayjs(val).format("DD MMM YYYY") : "—"}
          </Text>
        </Space>
      ),
    },
    {
      title: "Investment Name & Plan",
      dataIndex: "name",
      key: "name",
      render: (val, record) => (
        <div>
          <Text strong style={{ color: "#0f172a", fontSize: 13, display: "block" }}>
            {val || "Investment"}
          </Text>
          {record.notes && record.notes !== "Recorded in Daily Ledger" && (
            <Text type="secondary" style={{ fontSize: 11 }}>
              {record.notes}
            </Text>
          )}
        </div>
      ),
    },
    {
      title: "Asset Type",
      dataIndex: "type",
      key: "type",
      width: 140,
      render: (val) => {
        const cfg = TYPE_CONFIG[val] || TYPE_CONFIG.Other;
        return (
          <Tag
            style={{
              borderRadius: 6,
              padding: "2px 8px",
              fontWeight: 600,
              fontSize: 12,
              background: cfg.bg,
              color: cfg.text,
              border: `1px solid ${cfg.text}30`,
              whiteSpace: "nowrap",
            }}
          >
            {cfg.icon} {val || "SIP"}
          </Tag>
        );
      },
    },
    {
      title: "Payment Mode",
      dataIndex: "paymentMode",
      key: "paymentMode",
      width: 120,
      render: (mode) => (
        <Tag
          style={{
            borderRadius: 6,
            fontWeight: 600,
            fontSize: 11,
            background: mode === "bank" ? "#eff6ff" : "#fff7ed",
            color: mode === "bank" ? "#1d4ed8" : "#c2410c",
            border: mode === "bank" ? "1px solid #bfdbfe" : "1px solid #fed7aa",
            whiteSpace: "nowrap",
          }}
        >
          {mode === "bank" ? "🏦 Bank / Net" : "💵 Cash"}
        </Tag>
      ),
    },
    {
      title: "Amount Invested",
      dataIndex: "amount",
      key: "amount",
      align: "right",
      width: 150,
      render: (amount) => (
        <Text strong style={{ color: "#0d9488", fontSize: 15, fontWeight: 700, whiteSpace: "nowrap" }}>
          ₹{fmt(amount)}
        </Text>
      ),
    },
  ];

  return (
    <Card
      bordered={false}
      style={{
        borderRadius: 20,
        boxShadow: "0 4px 20px rgba(0,0,0,0.03)",
        background: "#ffffff",
        border: "1px solid #e2e8f0",
        marginBottom: 20,
        overflow: "hidden",
      }}
      bodyStyle={{ padding: isMobile ? "16px 14px" : "20px 24px" }}
    >
      {/* ─── CARD HEADER ─── */}
      <div
        style={{
          display: "flex",
          flexDirection: isMobile ? "column" : "row",
          justifyContent: "space-between",
          alignItems: isMobile ? "stretch" : "center",
          gap: 12,
          marginBottom: 16,
          borderBottom: "1px solid #f1f5f9",
          paddingBottom: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: "linear-gradient(135deg, #0d9488 0%, #047857 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#ffffff",
              fontSize: 20,
              boxShadow: "0 4px 12px rgba(13, 148, 136, 0.25)",
              flexShrink: 0,
            }}
          >
            <FundOutlined />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 2 }}>
              <Title
                level={4}
                style={{
                  margin: 0,
                  fontWeight: 800,
                  color: "#0f172a",
                  fontSize: isMobile ? 16 : 18,
                  lineHeight: 1.3,
                  whiteSpace: "normal",
                  wordBreak: "keep-all",
                }}
              >
                Investment Portfolio & Tracking
              </Title>
              <Tag
                style={{
                  background: "#f0fdfa",
                  color: "#0f766e",
                  border: "1px solid #99f6e4",
                  fontWeight: 700,
                  fontSize: 10,
                  borderRadius: 6,
                  margin: 0,
                }}
              >
                Auto-Synced from Daily Ledger
              </Tag>
            </div>
            <Text type="secondary" style={{ fontSize: 12, lineHeight: 1.3, display: "block" }}>
              Track wealth accumulation, SIPs, fixed deposits, and long-term business savings
            </Text>
          </div>
        </div>

        <Space wrap style={{ alignSelf: isMobile ? "stretch" : "auto" }}>
          <Button
            icon={<PieChartOutlined />}
            onClick={() => openSplitModal(selectedSipMonth)}
            style={{
              borderColor: "#0d9488",
              color: "#0f766e",
              background: "#f0fdfa",
              borderRadius: 10,
              fontWeight: 700,
              height: 38,
              padding: "0 16px",
            }}
          >
            Month-End SIP Split
          </Button>
          <Tooltip title="Investments can be added directly via Daily Ledger entries">
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => navigate("/ledger")}
              style={{
                background: "linear-gradient(135deg, #0d9488 0%, #0f766e 100%)",
                borderColor: "#0d9488",
                borderRadius: 10,
                fontWeight: 700,
                height: 38,
                padding: "0 18px",
                boxShadow: "0 2px 8px rgba(13, 148, 136, 0.2)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              Add in Daily Ledger
            </Button>
          </Tooltip>
        </Space>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <Spin tip="Loading investment portfolio..." />
        </div>
      ) : (
        <>
          {/* ─── METRIC STATS BANNER ─── */}
          <Row gutter={[12, 12]} style={{ marginBottom: 18 }}>
            {/* Stat 1: Period Investment */}
            <Col xs={12} lg={6}>
              <div
                style={{
                  background: "linear-gradient(145deg, #f0fdfa 0%, #ccfbf1 100%)",
                  border: "1px solid #99f6e4",
                  borderRadius: 14,
                  padding: isMobile ? "12px" : "16px",
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 2 }}>
                    <Text style={{ fontSize: 10, fontWeight: 700, color: "#0f766e", textTransform: "uppercase" }}>
                      Period Invested
                    </Text>
                    <RiseOutlined style={{ color: "#0d9488", fontSize: 14 }} />
                  </div>
                  <Title level={3} style={{ margin: 0, fontWeight: 800, color: "#0f766e", fontSize: isMobile ? 18 : 24 }}>
                    ₹{fmt(periodTotal)}
                  </Title>
                </div>
                <div style={{ marginTop: 6 }}>
                  <Text type="secondary" style={{ fontSize: 10, color: "#047857" }}>
                    {count} {count === 1 ? "entry" : "entries"}
                  </Text>
                </div>
              </div>
            </Col>

            {/* Stat 2: Lifetime / All-Time Assets */}
            <Col xs={12} lg={6}>
              <div
                style={{
                  background: "linear-gradient(145deg, #f8fafc 0%, #f1f5f9 100%)",
                  border: "1px solid #e2e8f0",
                  borderRadius: 14,
                  padding: isMobile ? "12px" : "16px",
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 2 }}>
                    <Text style={{ fontSize: 10, fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                      All-Time Total
                    </Text>
                    <SafetyCertificateOutlined style={{ color: "#2563eb", fontSize: 14 }} />
                  </div>
                  <Title level={3} style={{ margin: 0, fontWeight: 800, color: "#1e293b", fontSize: isMobile ? 18 : 24 }}>
                    ₹{fmt(allTimeTotal)}
                  </Title>
                </div>
                <div style={{ marginTop: 6 }}>
                  <Text type="secondary" style={{ fontSize: 10 }}>
                    {allTimeCount} lifetime records
                  </Text>
                </div>
              </div>
            </Col>

            {/* Stat 3: Digital / Bank Share */}
            <Col xs={12} lg={6}>
              <div
                style={{
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  borderRadius: 14,
                  padding: isMobile ? "12px" : "16px",
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 2 }}>
                    <Text style={{ fontSize: 10, fontWeight: 700, color: "#1e40af", textTransform: "uppercase" }}>
                      Bank / Digital
                    </Text>
                    <BankOutlined style={{ color: "#2563eb", fontSize: 14 }} />
                  </div>
                  <Title level={3} style={{ margin: 0, fontWeight: 800, color: "#1d4ed8", fontSize: isMobile ? 18 : 24 }}>
                    ₹{fmt(breakdownByMode.bank || 0)}
                  </Title>
                </div>
                <div style={{ marginTop: 6 }}>
                  <Text style={{ fontSize: 10, color: "#3b82f6" }}>
                    Online & auto-debits
                  </Text>
                </div>
              </div>
            </Col>

            {/* Stat 4: Cash Investments */}
            <Col xs={12} lg={6}>
              <div
                style={{
                  background: "#fff7ed",
                  border: "1px solid #fed7aa",
                  borderRadius: 14,
                  padding: isMobile ? "12px" : "16px",
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 2 }}>
                    <Text style={{ fontSize: 10, fontWeight: 700, color: "#9a3412", textTransform: "uppercase" }}>
                      Cash Outflow
                    </Text>
                    <WalletOutlined style={{ color: "#ea580c", fontSize: 14 }} />
                  </div>
                  <Title level={3} style={{ margin: 0, fontWeight: 800, color: "#c2410c", fontSize: isMobile ? 18 : 24 }}>
                    ₹{fmt(breakdownByMode.cash || 0)}
                  </Title>
                </div>
                <div style={{ marginTop: 6 }}>
                  <Text style={{ fontSize: 10, color: "#ea580c" }}>
                    Physical cash
                  </Text>
                </div>
              </div>
            </Col>
          </Row>

          {/* ─── ASSET ALLOCATION BREAKDOWN ─── */}
          {breakdownByType.length > 0 && (
            <div
              style={{
                background: "#f8fafc",
                border: "1px solid #f1f5f9",
                borderRadius: 14,
                padding: isMobile ? "12px 14px" : "16px 20px",
                marginBottom: 18,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <Text strong style={{ fontSize: 12, color: "#334155" }}>
                  Asset Class Breakdown
                </Text>
                <Text type="secondary" style={{ fontSize: 11 }}>
                  Distribution
                </Text>
              </div>

              <Row gutter={[10, 10]}>
                {breakdownByType.map((b, idx) => {
                  const cfg = TYPE_CONFIG[b.type] || TYPE_CONFIG.Other;
                  return (
                    <Col xs={12} sm={8} md={6} lg={4} key={idx}>
                      <div
                        style={{
                          background: "#ffffff",
                          border: "1px solid #e2e8f0",
                          borderRadius: 10,
                          padding: "8px 10px",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 2 }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: cfg.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {cfg.icon} {b.type}
                          </span>
                          <span style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8" }}>
                            {b.percent}%
                          </span>
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>
                          ₹{fmt(b.amount)}
                        </div>
                        <Progress
                          percent={b.percent}
                          size="small"
                          showInfo={false}
                          strokeColor={cfg.text}
                          trailColor="#f1f5f9"
                          style={{ margin: "2px 0 0 0" }}
                        />
                      </div>
                    </Col>
                  );
                })}
              </Row>
            </div>
          )}

          {/* ─── MONTH-END SIP SPLIT TRACKER ─── */}
          <div
            style={{
              background: "linear-gradient(135deg, #f0fdfa 0%, #ffffff 100%)",
              border: "1px solid #99f6e4",
              borderRadius: 14,
              padding: isMobile ? "12px 14px" : "16px 20px",
              marginBottom: 18,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
              <div>
                <Text strong style={{ fontSize: 13, color: "#0f766e", display: "block" }}>
                  <PieChartOutlined style={{ marginRight: 6 }} />
                  Month-End SIP Split
                </Text>
                <Text type="secondary" style={{ fontSize: 11 }}>
                  Split your monthly accumulated SIP pool into individual SIP funds at month-end
                </Text>
              </div>
              <Space wrap size={8}>
                <Select
                  size="small"
                  value={selectedSipMonth}
                  onChange={setSelectedSipMonth}
                  style={{ minWidth: 140 }}
                >
                  {sipMonthlySummary.map((m) => (
                    <Option key={m.month} value={m.month}>
                      {dayjs(`${m.month}-01`).format("MMM YYYY")}
                    </Option>
                  ))}
                </Select>
                <Button
                  size="small"
                  type="primary"
                  icon={<PieChartOutlined />}
                  onClick={() => openSplitModal(selectedSipMonth)}
                  style={{ background: "#0d9488", borderColor: "#0d9488", borderRadius: 8, fontWeight: 600 }}
                >
                  {activeMonthSplit.allocations.length > 0 ? "Edit Split" : "Split Now"}
                </Button>
              </Space>
            </div>

            <Row gutter={[10, 10]} style={{ marginBottom: activeMonthSplit.allocations.length > 0 ? 12 : 0 }}>
              <Col xs={8}>
                <div style={{ background: "#ffffff", borderRadius: 10, padding: "8px 10px", border: "1px solid #e2e8f0" }}>
                  <Text type="secondary" style={{ fontSize: 10, fontWeight: 700, display: "block" }}>MONTHLY SIP POOL</Text>
                  <Text strong style={{ fontSize: isMobile ? 14 : 16, color: "#0f172a" }}>₹{fmt(activeMonthSplit.poolTotal)}</Text>
                </div>
              </Col>
              <Col xs={8}>
                <div style={{ background: "#ffffff", borderRadius: 10, padding: "8px 10px", border: "1px solid #a7f3d0" }}>
                  <Text type="secondary" style={{ fontSize: 10, fontWeight: 700, display: "block" }}>SPLIT ALLOCATED</Text>
                  <Text strong style={{ fontSize: isMobile ? 14 : 16, color: "#059669" }}>₹{fmt(activeMonthSplit.allocatedTotal)}</Text>
                </div>
              </Col>
              <Col xs={8}>
                <div style={{ background: "#ffffff", borderRadius: 10, padding: "8px 10px", border: "1px solid #fde68a" }}>
                  <Text type="secondary" style={{ fontSize: 10, fontWeight: 700, display: "block" }}>UNSPLIT</Text>
                  <Text strong style={{ fontSize: isMobile ? 14 : 16, color: activeMonthSplit.remainingTotal < 0 ? "#dc2626" : "#d97706" }}>
                    ₹{fmt(activeMonthSplit.remainingTotal)}
                  </Text>
                </div>
              </Col>
            </Row>

            {activeMonthSplit.allocations.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {activeMonthSplit.allocations.map((a, idx) => (
                  <Tag
                    key={idx}
                    style={{
                      background: "#ffffff",
                      border: "1px solid #99f6e4",
                      borderRadius: 8,
                      padding: "4px 10px",
                      fontSize: 12,
                      margin: 0,
                      color: "#0f172a",
                    }}
                  >
                    <strong style={{ color: "#0f766e" }}>{a.name}</strong> ({a.category || "SIP"}): <strong>₹{fmt(a.amount)}</strong>
                  </Tag>
                ))}
              </div>
            )}
          </div>

          {/* ─── RECENT TRANSACTIONS ─── */}
          <div>
            <div
              style={{
                display: "flex",
                flexDirection: isMobile ? "row" : "row",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 10,
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <HistoryOutlined style={{ color: "#64748b", fontSize: 13 }} />
                <Text strong style={{ fontSize: 13, color: "#0f172a" }}>
                  Recent Investment Records
                </Text>
              </div>
              <Button
                type="link"
                onClick={() => navigate("/ledger")}
                icon={<ArrowRightOutlined />}
                style={{ padding: 0, fontSize: 12, fontWeight: 600, color: "#0d9488" }}
              >
                View Full Daily Ledger
              </Button>
            </div>

            {recentInvestments.length === 0 ? (
              <div
                style={{
                  textAlign: "center",
                  padding: "28px 16px",
                  background: "#f8fafc",
                  borderRadius: 14,
                  border: "1px dashed #cbd5e1",
                }}
              >
                <FundOutlined style={{ fontSize: 32, color: "#0d9488", opacity: 0.6, marginBottom: 6 }} />
                <Title level={5} style={{ margin: 0, color: "#475569", fontSize: 14 }}>
                  No Investments Logged Yet
                </Title>
                <Text type="secondary" style={{ fontSize: 11, display: "block", marginTop: 2, maxWidth: 360, margin: "2px auto 10px auto" }}>
                  To record SIP, Fixed Deposits, or Mutual Funds, add an investment row in your Daily Ledger.
                </Text>
                <Button
                  type="primary"
                  onClick={() => navigate("/ledger")}
                  icon={<PlusOutlined />}
                  style={{
                    background: "#0d9488",
                    borderColor: "#0d9488",
                    borderRadius: 8,
                    fontWeight: 600,
                    fontSize: 12,
                  }}
                >
                  Record in Daily Ledger
                </Button>
              </div>
            ) : isMobile ? (
              /* Mobile Card View */
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {recentInvestments.map((r, idx) => {
                  const cfg = TYPE_CONFIG[r.type] || TYPE_CONFIG.Other;
                  return (
                    <div
                      key={r.id || idx}
                      style={{
                        background: "#ffffff",
                        border: "1px solid #e2e8f0",
                        borderRadius: 12,
                        padding: "10px 12px",
                        boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
                      }}
                    >
                      {/* Top line: Date + Type & Mode Tags */}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <CalendarOutlined style={{ color: "#94a3b8", fontSize: 11 }} />
                          <Text strong style={{ fontSize: 11, color: "#475569" }}>
                            {r.date ? dayjs(r.date).format("DD MMM YYYY") : "—"}
                          </Text>
                        </div>
                        <div style={{ display: "flex", gap: 4 }}>
                          <Tag
                            style={{
                              borderRadius: 4,
                              fontWeight: 600,
                              fontSize: 10,
                              background: cfg.bg,
                              color: cfg.text,
                              border: `1px solid ${cfg.text}30`,
                              margin: 0,
                              padding: "1px 6px",
                            }}
                          >
                            {cfg.icon} {r.type || "SIP"}
                          </Tag>
                          <Tag
                            style={{
                              borderRadius: 4,
                              fontWeight: 600,
                              fontSize: 10,
                              background: r.paymentMode === "bank" ? "#eff6ff" : "#fff7ed",
                              color: r.paymentMode === "bank" ? "#1d4ed8" : "#c2410c",
                              border: r.paymentMode === "bank" ? "1px solid #bfdbfe" : "1px solid #fed7aa",
                              margin: 0,
                              padding: "1px 6px",
                            }}
                          >
                            {r.paymentMode === "bank" ? "🏦 Bank" : "💵 Cash"}
                          </Tag>
                        </div>
                      </div>

                      {/* Bottom line: Name & Amount */}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div style={{ flex: 1, paddingRight: 8, minWidth: 0 }}>
                          <Text strong style={{ color: "#0f172a", fontSize: 13, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {r.name || "Investment"}
                          </Text>
                          {r.notes && r.notes !== "Recorded in Daily Ledger" && (
                            <Text type="secondary" style={{ fontSize: 10, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {r.notes}
                            </Text>
                          )}
                        </div>
                        <Text strong style={{ color: "#0d9488", fontSize: 15, fontWeight: 800, whiteSpace: "nowrap" }}>
                          ₹{fmt(r.amount)}
                        </Text>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Desktop Table View */
              <div style={{ overflowX: "auto" }}>
                <Table
                  dataSource={recentInvestments}
                  columns={columns}
                  pagination={false}
                  rowKey={(r, index) => r.id || `${r.date}_${index}`}
                  size="small"
                  style={{ background: "#ffffff" }}
                  scroll={{ x: 600 }}
                />
              </div>
            )}
          </div>
        </>
      )}

      {/* ─── MONTH-END SIP SPLIT MODAL ─── */}
      <Modal
        title={
          <Space>
            <PieChartOutlined style={{ color: "#0d9488", fontSize: 18 }} />
            <span style={{ fontWeight: 700 }}>Month-End SIP Split</span>
          </Space>
        }
        open={splitModalOpen}
        onCancel={() => setSplitModalOpen(false)}
        onOk={handleSaveSplit}
        confirmLoading={savingSplit}
        okText="Save SIP Split"
        okButtonProps={{ style: { background: "#0d9488", borderColor: "#0d9488", fontWeight: 600 } }}
        width={620}
        destroyOnClose
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, margin: "12px 0 16px 0", padding: "12px 14px", background: "#f0fdfa", borderRadius: 12, border: "1px solid #99f6e4" }}>
          <div>
            <Text type="secondary" style={{ fontSize: 11, display: "block", marginBottom: 4 }}>Select Month</Text>
            <DatePicker
              picker="month"
              value={splitMonth}
              allowClear={false}
              onChange={(d) => d && loadMonthSplitIntoModal(d)}
              format="MMMM YYYY"
            />
          </div>
          <div style={{ display: "flex", gap: 18 }}>
            <div>
              <Text type="secondary" style={{ fontSize: 10, fontWeight: 700, display: "block" }}>SIP POOL</Text>
              <Text strong style={{ fontSize: 16, color: "#0f172a" }}>₹{fmt(splitPoolTotal)}</Text>
            </div>
            <div>
              <Text type="secondary" style={{ fontSize: 10, fontWeight: 700, display: "block" }}>SPLIT</Text>
              <Text strong style={{ fontSize: 16, color: "#059669" }}>₹{fmt(modalAllocatedSum)}</Text>
            </div>
            <div>
              <Text type="secondary" style={{ fontSize: 10, fontWeight: 700, display: "block" }}>REMAINING</Text>
              <Text strong style={{ fontSize: 16, color: modalRemaining < 0 ? "#dc2626" : "#d97706" }}>₹{fmt(modalRemaining)}</Text>
            </div>
          </div>
        </div>

        {loadingSplit ? (
          <div style={{ textAlign: "center", padding: 30 }}><Spin /></div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {splitRows.map((row, idx) => (
              <Row key={idx} gutter={[8, 8]} align="middle" style={{ background: "#f8fafc", padding: 8, borderRadius: 10, border: "1px solid #e2e8f0" }}>
                <Col xs={24} sm={9}>
                  <Input
                    placeholder="SIP / Fund Name (e.g. HDFC Flexi)"
                    value={row.name}
                    onChange={(e) => {
                      const next = [...splitRows];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setSplitRows(next);
                    }}
                  />
                </Col>
                <Col xs={12} sm={6}>
                  <AutoComplete
                    allowClear
                    value={row.category}
                    placeholder="Type or select category"
                    style={{ width: "100%" }}
                    options={sipCategoryOptions}
                    filterOption={(input, option) =>
                      String(option?.value || "").toLowerCase().includes(input.toLowerCase())
                    }
                    onChange={(val) => {
                      const next = [...splitRows];
                      next[idx] = { ...next[idx], category: val || "" };
                      setSplitRows(next);
                    }}
                  />
                </Col>
                <Col xs={10} sm={7}>
                  <InputNumber
                    prefix="₹"
                    min={0}
                    placeholder="Amount"
                    style={{ width: "100%" }}
                    value={row.amount}
                    onChange={(val) => {
                      const next = [...splitRows];
                      next[idx] = { ...next[idx], amount: val };
                      setSplitRows(next);
                    }}
                  />
                </Col>
                <Col xs={2} sm={2} style={{ textAlign: "right" }}>
                  <Button
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    disabled={splitRows.length === 1}
                    onClick={() => setSplitRows(splitRows.filter((_, i) => i !== idx))}
                  />
                </Col>
              </Row>
            ))}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
              <Space wrap>
                <Button
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() => setSplitRows([...splitRows, { name: "", category: "SIP", amount: null, notes: "" }])}
                >
                  Add SIP Row
                </Button>
                <Popconfirm
                  title="Clear all saved splits for this month?"
                  onConfirm={handleDeleteSplit}
                  okText="Clear"
                  okButtonProps={{ danger: true }}
                >
                  <Button danger size="small" type="text">
                    Reset Month Split
                  </Button>
                </Popconfirm>
              </Space>
              {modalRemaining > 0 && (
                <Button
                  size="small"
                  onClick={() => {
                    const emptyIdx = splitRows.findIndex((r) => !r.amount);
                    const next = [...splitRows];
                    if (emptyIdx > -1) {
                      next[emptyIdx] = { ...next[emptyIdx], amount: modalRemaining };
                    } else {
                      next.push({ name: "Remaining SIP", category: "SIP", amount: modalRemaining, notes: "" });
                    }
                    setSplitRows(next);
                  }}
                >
                  Fill Remaining (₹{fmt(modalRemaining)})
                </Button>
              )}
            </div>

            <Input.TextArea
              rows={2}
              placeholder="Optional month-end notes..."
              value={splitNotes}
              onChange={(e) => setSplitNotes(e.target.value)}
              style={{ marginTop: 6, borderRadius: 8 }}
            />
          </div>
        )}
      </Modal>
    </Card>
  );
};

export default InvestmentPortfolio;
