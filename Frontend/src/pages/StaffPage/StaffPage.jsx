import React, { useState, useEffect, useMemo } from "react";
import {
  Card, Row, Col, Table, Button, Input, InputNumber, Select, DatePicker,
  Modal, Form, message, Typography, Space, Tag, Popconfirm, Empty, Statistic, Tabs
} from "antd";
import {
  PlusOutlined, EditOutlined, DeleteOutlined, TeamOutlined,
  DollarOutlined, SearchOutlined, PhoneOutlined, CalendarOutlined,
  FilePdfOutlined
} from "@ant-design/icons";
import dayjs from "dayjs";
import isBetween from "dayjs/plugin/isBetween";
import api from "../../services/api";
import { exportReportPDF, formatPdfCurrency } from "../../utils/pdfExport";

dayjs.extend(isBetween);

const { Title, Text } = Typography;
const { Option } = Select;
const { RangePicker } = DatePicker;

const SOURCE_LABELS = {
  home_cash: { color: "green", label: "Home / Shop Cash" },
  bank_account: { color: "purple", label: "Bank Account" },
  credit_card: { color: "red", label: "Credit Card" },
  cc_loan: { color: "cyan", label: "CC Loan" },
};

const StaffPage = () => {
  const [staffList, setStaffList] = useState([]);
  const [salaryHistory, setSalaryHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [payTypeFilter, setPayTypeFilter] = useState("all");

  // Payment history & Daily filter states
  const [paymentPreset, setPaymentPreset] = useState("this_month");
  const [paymentDateRange, setPaymentDateRange] = useState([
    dayjs().startOf("month"),
    dayjs().endOf("month"),
  ]);
  const [paymentStaffFilter, setPaymentStaffFilter] = useState("all");
  const [paymentSearch, setPaymentSearch] = useState("");

  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [staffPayType, setStaffPayType] = useState("monthly");
  const [staffForm] = Form.useForm();

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payingStaff, setPayingStaff] = useState(null);
  const [paySource, setPaySource] = useState("home_cash");
  const [creditCards, setCreditCards] = useState([]);
  const [ccLoanAccounts, setCcLoanAccounts] = useState([]);
  const [payForm] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [staffRes, expRes, cardRes, loanRes] = await Promise.all([
        api.get("/staff/list"),
        api.get("/home-expenses?category=staff_salary"),
        api.get("/credit-cards").catch(() => []),
        api.get("/cc-loans").catch(() => []),
      ]);
      setStaffList(staffRes || []);
      setSalaryHistory(expRes || []);
      setCreditCards(cardRes || []);
      setCcLoanAccounts(loanRes || []);
    } catch (err) {
      message.error("Failed to fetch staff data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handlePaymentPreset = (preset) => {
    setPaymentPreset(preset);
    if (preset === "today") {
      setPaymentDateRange([dayjs().startOf("day"), dayjs().endOf("day")]);
    } else if (preset === "yesterday") {
      const y = dayjs().subtract(1, "day");
      setPaymentDateRange([y.startOf("day"), y.endOf("day")]);
    } else if (preset === "this_week") {
      setPaymentDateRange([dayjs().startOf("week"), dayjs().endOf("week")]);
    } else if (preset === "this_month") {
      setPaymentDateRange([dayjs().startOf("month"), dayjs().endOf("month")]);
    } else if (preset === "all") {
      setPaymentDateRange(null);
    }
  };

  const filteredStaff = useMemo(() => {
    return staffList.filter((s) => {
      const type = s.payType || "monthly";
      if (payTypeFilter !== "all" && type !== payTypeFilter) return false;
      if (!searchText.trim()) return true;
      const q = searchText.toLowerCase();
      return (
        (s.name || "").toLowerCase().includes(q) ||
        (s.position || "").toLowerCase().includes(q) ||
        (s.contact || "").toLowerCase().includes(q)
      );
    });
  }, [staffList, searchText, payTypeFilter]);

  const filteredPayments = useMemo(() => {
    return (salaryHistory || []).filter((exp) => {
      if (paymentDateRange && paymentDateRange[0] && paymentDateRange[1]) {
        const d = dayjs(exp.date);
        if (!d.isBetween(paymentDateRange[0].startOf("day"), paymentDateRange[1].endOf("day"), null, "[]")) {
          return false;
        }
      }
      if (paymentStaffFilter !== "all") {
        const sid = exp.staffId?._id || exp.staffId;
        const staffObj = staffList.find((s) => String(s._id) === String(paymentStaffFilter));
        const nameMatch = staffObj?.name && (exp.description || "").toLowerCase().includes(staffObj.name.toLowerCase());
        if (String(sid) !== String(paymentStaffFilter) && !nameMatch) return false;
      }
      if (paymentSearch.trim()) {
        const q = paymentSearch.toLowerCase();
        return (
          (exp.description || "").toLowerCase().includes(q) ||
          (exp.notes || "").toLowerCase().includes(q) ||
          (exp.paymentSource || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [salaryHistory, paymentDateRange, paymentStaffFilter, paymentSearch, staffList]);

  // Group filtered payments day-by-day for Daily Staff Payments view
  const dailyBreakdown = useMemo(() => {
    const map = {};
    filteredPayments.forEach((exp) => {
      const dayKey = dayjs(exp.date).format("YYYY-MM-DD");
      if (!map[dayKey]) {
        map[dayKey] = {
          date: dayKey,
          count: 0,
          cash: 0,
          bank: 0,
          cc: 0,
          total: 0,
          entries: [],
        };
      }
      const amt = Number(exp.amount) || 0;
      map[dayKey].count += 1;
      map[dayKey].total += amt;
      if (exp.paymentSource === "bank_account") map[dayKey].bank += amt;
      else if (exp.paymentSource === "credit_card" || exp.paymentSource === "cc_loan") map[dayKey].cc += amt;
      else map[dayKey].cash += amt;
      map[dayKey].entries.push(exp);
    });
    return Object.values(map).sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [filteredPayments]);

  const monthlyCount = useMemo(
    () => staffList.filter((m) => (m.payType || "monthly") === "monthly").length,
    [staffList]
  );

  const dailyCount = useMemo(
    () => staffList.filter((m) => m.payType === "daily").length,
    [staffList]
  );

  const totalMonthlyPayroll = useMemo(
    () =>
      staffList
        .filter((m) => (m.payType || "monthly") === "monthly")
        .reduce((s, m) => s + (Number(m.salary) || 0), 0),
    [staffList]
  );

  const totalDailyWageRate = useMemo(
    () =>
      staffList
        .filter((m) => m.payType === "daily")
        .reduce((s, m) => s + (Number(m.salary) || 0), 0),
    [staffList]
  );

  const paidInRangeByStaff = useMemo(() => {
    const map = {};
    filteredPayments.forEach((exp) => {
      const sid = exp.staffId?._id || exp.staffId;
      if (sid) {
        map[sid] = (map[sid] || 0) + (Number(exp.amount) || 0);
      } else if (exp.description) {
        const descLower = exp.description.toLowerCase();
        const matched = staffList.find((s) => s.name && descLower.includes(s.name.toLowerCase()));
        if (matched) {
          map[matched._id] = (map[matched._id] || 0) + (Number(exp.amount) || 0);
        }
      }
    });
    return map;
  }, [filteredPayments, staffList]);

  const totalPaidInRange = useMemo(
    () => filteredPayments.reduce((s, e) => s + (Number(e.amount) || 0), 0),
    [filteredPayments]
  );

  const todayPaidTotal = useMemo(() => {
    const todayStr = dayjs().format("YYYY-MM-DD");
    return (salaryHistory || [])
      .filter((e) => dayjs(e.date).format("YYYY-MM-DD") === todayStr)
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
  }, [salaryHistory]);

  const handleSaveStaff = async () => {
    if (submitting) return;
    try {
      const values = await staffForm.validateFields();
      setSubmitting(true);
      if (editingStaff) {
        await api.put(`/staff/${editingStaff._id}`, values);
        message.success("Staff member updated");
      } else {
        await api.post("/staff/create", values);
        message.success("Staff member added");
      }
      setStaffModalOpen(false);
      setEditingStaff(null);
      staffForm.resetFields();
      fetchData();
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.message || "Failed to save staff member");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteStaff = async (id) => {
    try {
      await api.delete(`/staff/${id}`);
      message.success("Staff member removed");
      fetchData();
    } catch (err) {
      message.error("Failed to remove staff member");
    }
  };

  const handleDeletePayment = async (expId) => {
    try {
      await api.delete(`/home-expenses/${expId}`);
      message.success("Salary / wage entry deleted");
      fetchData();
    } catch (err) {
      message.error("Failed to delete entry");
    }
  };

  const openPayModal = (staff, defaultDate = dayjs()) => {
    const isDaily = staff.payType === "daily";
    setPayingStaff(staff);
    setPaySource("home_cash");
    payForm.resetFields();
    payForm.setFieldsValue({
      daysWorked: 1,
      amount: staff.salary || 0,
      date: defaultDate,
      paymentSource: "home_cash",
      creditCardId: creditCards[0]?._id,
      ccLoanId: ccLoanAccounts[0]?._id,
      notes: isDaily
        ? `1 day @ ₹${Number(staff.salary || 0).toLocaleString("en-IN")}/day`
        : `${defaultDate.format("MMMM YYYY")} salary`,
    });
    setPayModalOpen(true);
  };

  const handlePaySalary = async () => {
    if (submitting || !payingStaff) return;
    try {
      const values = await payForm.validateFields();
      setSubmitting(true);
      const isDaily = payingStaff.payType === "daily";
      await api.post("/home-expenses", {
        description: isDaily
          ? `Daily Wage: ${payingStaff.name}`
          : `Staff Salary: ${payingStaff.name}`,
        amount: Number(values.amount) || 0,
        category: "staff_salary",
        paymentSource: values.paymentSource || "home_cash",
        creditCardId: values.paymentSource === "credit_card" ? values.creditCardId : undefined,
        ccLoanId: values.paymentSource === "cc_loan" ? values.ccLoanId : undefined,
        staffId: payingStaff._id,
        date: values.date.format("YYYY-MM-DD"),
        notes: values.notes || "",
      });
      message.success(`${isDaily ? "Daily wage" : "Salary"} recorded for ${payingStaff.name}`);
      setPayModalOpen(false);
      setPayingStaff(null);
      fetchData();
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.message || "Failed to record payment");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPDF = () => {
    const periodLabel =
      paymentDateRange && paymentDateRange[0] && paymentDateRange[1]
        ? `${paymentDateRange[0].format("DD MMM YYYY")} to ${paymentDateRange[1].format("DD MMM YYYY")}`
        : "All Time";

    exportReportPDF({
      title: "Staff Salary & Daily Wage Report",
      subtitle: `Period: ${periodLabel}`,
      summaryItems: [
        { label: "Total Staff", value: `${staffList.length} (${monthlyCount} Monthly, ${dailyCount} Daily)` },
        { label: "Monthly Base Payroll", value: formatPdfCurrency(totalMonthlyPayroll) },
        { label: "Daily Wage Total Rate", value: `${formatPdfCurrency(totalDailyWageRate)} / day` },
        { label: "Paid Today", value: formatPdfCurrency(todayPaidTotal) },
        { label: "Total Paid (Period)", value: formatPdfCurrency(totalPaidInRange) },
        { label: "Payment Entries", value: `${filteredPayments.length}` },
      ],
      sections: [
        {
          heading: "1. Staff Directory & Period Payout",
          columns: [
            { key: "name", label: "Staff Name", width: 2.2 },
            { key: "position", label: "Role", width: 1.4 },
            { key: "payType", label: "Type", width: 1.1 },
            { key: "rate", label: "Rate / Salary", width: 1.4, align: "right" },
            { key: "paid", label: "Paid (Period)", width: 1.4, align: "right" },
          ],
          rows: filteredStaff.map((s) => ({
            name: `${s.name} (${s.contact || "-"})`,
            position: s.position || "-",
            payType: s.payType === "daily" ? "Daily Wager" : "Monthly",
            rate: `${formatPdfCurrency(s.salary)} ${s.payType === "daily" ? "/ day" : "/ mo"}`,
            paid: formatPdfCurrency(paidInRangeByStaff[s._id] || 0),
          })),
        },
        {
          heading: "2. Daily Staff Payment Summary",
          columns: [
            { key: "date", label: "Date", width: 1.4 },
            { key: "count", label: "Entries", width: 0.8, align: "right" },
            { key: "cash", label: "Cash", width: 1.2, align: "right" },
            { key: "bank", label: "Bank", width: 1.2, align: "right" },
            { key: "cc", label: "CC / Loan", width: 1.2, align: "right" },
            { key: "total", label: "Day Total", width: 1.4, align: "right" },
          ],
          rows: dailyBreakdown.map((d) => ({
            date: dayjs(d.date).format("DD MMM YYYY (ddd)"),
            count: d.count,
            cash: formatPdfCurrency(d.cash),
            bank: formatPdfCurrency(d.bank),
            cc: formatPdfCurrency(d.cc),
            total: formatPdfCurrency(d.total),
          })),
          footerText: `Total Daily Staff Payout (${periodLabel}): ${formatPdfCurrency(totalPaidInRange)}`,
        },
        {
          heading: "3. Detailed Salary & Daily Wage Transactions",
          columns: [
            { key: "date", label: "Date", width: 1.2 },
            { key: "description", label: "Description", width: 2.3 },
            { key: "source", label: "Source", width: 1.3 },
            { key: "notes", label: "Notes", width: 1.8 },
            { key: "amount", label: "Amount", width: 1.2, align: "right" },
          ],
          rows: filteredPayments.map((p) => ({
            date: dayjs(p.date).format("DD MMM YYYY"),
            description: p.description || "-",
            source: (SOURCE_LABELS[p.paymentSource] || SOURCE_LABELS.home_cash).label,
            notes: p.notes || "-",
            amount: formatPdfCurrency(p.amount),
          })),
          footerText: `Total: ${formatPdfCurrency(totalPaidInRange)}`,
        },
      ],
      filename: `bharati_sweets_staff_salary_${dayjs().format("YYYYMMDD")}.pdf`,
    });
    message.success("Staff Salary PDF downloaded!");
  };

  const columns = [
    {
      title: "Staff Name",
      dataIndex: "name",
      render: (name, record) => (
        <div>
          <Text strong style={{ fontSize: 14, color: "#0f172a", display: "block" }}>{name}</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            <PhoneOutlined style={{ marginRight: 4 }} />{record.contact}
          </Text>
        </div>
      ),
    },
    {
      title: "Role / Position",
      dataIndex: "position",
      render: (pos) => <Tag color="blue" style={{ borderRadius: 6, fontWeight: 600 }}>{pos}</Tag>,
    },
    {
      title: "Pay Type",
      dataIndex: "payType",
      render: (type) =>
        type === "daily" ? (
          <Tag color="orange" style={{ borderRadius: 6, fontWeight: 600 }}>Daily Wager</Tag>
        ) : (
          <Tag color="geekblue" style={{ borderRadius: 6, fontWeight: 600 }}>Monthly</Tag>
        ),
    },
    {
      title: "Rate / Salary",
      dataIndex: "salary",
      align: "right",
      render: (amt, record) => (
        <Text strong>
          ₹{Number(amt || 0).toLocaleString("en-IN")}
          <Text type="secondary" style={{ fontSize: 11, fontWeight: 500 }}>
            {record.payType === "daily" ? " / day" : " / mo"}
          </Text>
        </Text>
      ),
      sorter: (a, b) => (a.salary || 0) - (b.salary || 0),
    },
    {
      title: "Paid (Selected Period)",
      key: "paidInPeriod",
      align: "right",
      render: (_, record) => {
        const paid = paidInRangeByStaff[record._id] || 0;
        return (
          <Text strong style={{ color: paid > 0 ? "#10b981" : "#94a3b8" }}>
            ₹{paid.toLocaleString("en-IN")}
          </Text>
        );
      },
    },
    {
      title: "Actions",
      key: "actions",
      width: 220,
      render: (_, record) => (
        <Space size={6}>
          <Button
            size="small"
            type="primary"
            icon={<DollarOutlined />}
            onClick={() => openPayModal(record)}
            style={{
              background: record.payType === "daily" ? "#f59e0b" : "#10b981",
              borderColor: record.payType === "daily" ? "#f59e0b" : "#10b981",
              borderRadius: 6,
              fontWeight: 600,
            }}
          >
            {record.payType === "daily" ? "Pay Wage" : "Pay Salary"}
          </Button>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => {
              const pType = record.payType || "monthly";
              setEditingStaff(record);
              setStaffPayType(pType);
              staffForm.setFieldsValue({ ...record, payType: pType });
              setStaffModalOpen(true);
            }}
          />
          <Popconfirm title="Remove this staff member?" onConfirm={() => handleDeleteStaff(record._id)} okButtonProps={{ danger: true }}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const paymentFilterBar = (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <Space wrap size={6}>
          {[
            { key: "today", label: "Today" },
            { key: "yesterday", label: "Yesterday" },
            { key: "this_week", label: "This Week" },
            { key: "this_month", label: "This Month" },
            { key: "all", label: "All Time" },
          ].map((p) => (
            <Button
              key={p.key}
              size="small"
              type={paymentPreset === p.key ? "primary" : "default"}
              onClick={() => handlePaymentPreset(p.key)}
              style={{ borderRadius: 14, fontWeight: 600 }}
            >
              {p.label}
            </Button>
          ))}
        </Space>
        <RangePicker
          value={paymentDateRange}
          onChange={(dates) => {
            setPaymentPreset("custom");
            setPaymentDateRange(dates);
          }}
          format="DD MMM YYYY"
        />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <Input
          placeholder="Search payments by description, note..."
          prefix={<SearchOutlined style={{ color: "#94a3b8" }} />}
          value={paymentSearch}
          onChange={(e) => setPaymentSearch(e.target.value)}
          allowClear
          style={{ maxWidth: 280, borderRadius: 8 }}
        />
        <Select
          value={paymentStaffFilter}
          onChange={setPaymentStaffFilter}
          style={{ minWidth: 200 }}
        >
          <Option value="all">All Staff Members</Option>
          {staffList.map((s) => (
            <Option key={s._id} value={s._id}>
              {s.name} ({s.payType === "daily" ? "Daily" : "Monthly"})
            </Option>
          ))}
        </Select>
      </div>
    </div>
  );

  return (
    <div style={{ padding: "0 4px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
        <div>
          <Title level={2} style={{ margin: 0, fontWeight: 700, fontSize: "1.5rem" }}>
            <TeamOutlined style={{ marginRight: 10, color: "#3b82f6" }} />
            Staff & Daily Payroll
          </Title>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Manage monthly staff & daily wagers, track daily staff payments, and export PDF reports.
          </Text>
        </div>
        <Space wrap>
          <Button
            size="large"
            icon={<FilePdfOutlined />}
            onClick={handleDownloadPDF}
            style={{ borderRadius: 10, height: 42, fontWeight: 600, borderColor: "#cbd5e1" }}
          >
            Download PDF
          </Button>
          <Button
            type="primary"
            size="large"
            icon={<PlusOutlined />}
            onClick={() => {
              setEditingStaff(null);
              setStaffPayType("monthly");
              staffForm.resetFields();
              staffForm.setFieldsValue({ payType: "monthly" });
              setStaffModalOpen(true);
            }}
            style={{ borderRadius: 10, height: 42, fontWeight: 700, background: "#4a151b", borderColor: "#4a151b" }}
          >
            Add Staff
          </Button>
        </Space>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={12} sm={6}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #3b82f6" }}>
            <Statistic title="Total Staff" value={staffList.length} valueStyle={{ fontWeight: 700, color: "#3b82f6" }} />
            <Text type="secondary" style={{ fontSize: 11 }}>{monthlyCount} Monthly · {dailyCount} Daily</Text>
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #8b5cf6" }}>
            <Statistic title="Monthly Payroll" value={totalMonthlyPayroll} prefix="₹" valueStyle={{ fontWeight: 700, color: "#8b5cf6" }} />
            <Text type="secondary" style={{ fontSize: 11 }}>Daily Rate: ₹{totalDailyWageRate.toLocaleString("en-IN")}/day</Text>
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #f59e0b" }}>
            <Statistic title="Paid Today" value={todayPaidTotal} prefix="₹" valueStyle={{ fontWeight: 700, color: "#d97706" }} />
            <Text type="secondary" style={{ fontSize: 11 }}>{dayjs().format("DD MMM YYYY")}</Text>
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #10b981" }}>
            <Statistic title="Paid (Selected Period)" value={totalPaidInRange} prefix="₹" valueStyle={{ fontWeight: 700, color: "#10b981" }} />
            <Text type="secondary" style={{ fontSize: 11 }}>{filteredPayments.length} payment entries</Text>
          </Card>
        </Col>
      </Row>

      <Card bordered={false} style={{ borderRadius: 18 }}>
        <Tabs
          defaultActiveKey="directory"
          items={[
            {
              key: "directory",
              label: <Space><TeamOutlined />Staff Directory ({filteredStaff.length})</Space>,
              children: (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
                    <Input
                      placeholder="Search staff by name, role, or phone..."
                      prefix={<SearchOutlined style={{ color: "#94a3b8" }} />}
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      allowClear
                      style={{ maxWidth: 360, borderRadius: 10, height: 38 }}
                    />
                    <Space wrap>
                      {[
                        { key: "all", label: `All (${staffList.length})` },
                        { key: "monthly", label: `Monthly (${monthlyCount})` },
                        { key: "daily", label: `Daily Wagers (${dailyCount})` },
                      ].map((f) => (
                        <Button
                          key={f.key}
                          size="small"
                          type={payTypeFilter === f.key ? "primary" : "default"}
                          onClick={() => setPayTypeFilter(f.key)}
                          style={{ borderRadius: 16, fontWeight: 600 }}
                        >
                          {f.label}
                        </Button>
                      ))}
                    </Space>
                  </div>
                  <div className="responsive-table-container">
                    <Table
                      dataSource={filteredStaff}
                      columns={columns}
                      rowKey="_id"
                      loading={loading}
                      scroll={{ x: 720 }}
                      pagination={{ pageSize: 10 }}
                      locale={{ emptyText: <Empty description="No staff members added yet" /> }}
                    />
                  </div>
                </>
              ),
            },
            {
              key: "daily",
              label: <Space><CalendarOutlined />Daily Staff Payments ({dailyBreakdown.length} days)</Space>,
              children: (
                <>
                  {paymentFilterBar}
                  <div className="responsive-table-container">
                    <Table
                      dataSource={dailyBreakdown}
                      rowKey="date"
                      size="small"
                      scroll={{ x: 680 }}
                      pagination={{ pageSize: 12 }}
                      locale={{ emptyText: <Empty description="No staff payments in this date range" /> }}
                      expandable={{
                        expandedRowRender: (day) => (
                          <Table
                            dataSource={day.entries}
                            rowKey="_id"
                            size="small"
                            pagination={false}
                            columns={[
                              { title: "Description", dataIndex: "description", render: (t) => <Text strong>{t}</Text> },
                              {
                                title: "Source",
                                dataIndex: "paymentSource",
                                width: 150,
                                render: (s) => {
                                  const cfg = SOURCE_LABELS[s] || SOURCE_LABELS.home_cash;
                                  return <Tag color={cfg.color}>{cfg.label}</Tag>;
                                },
                              },
                              { title: "Notes", dataIndex: "notes" },
                              {
                                title: "Amount",
                                dataIndex: "amount",
                                align: "right",
                                width: 120,
                                render: (a) => <Text strong style={{ color: "#10b981" }}>₹{Number(a || 0).toLocaleString("en-IN")}</Text>,
                              },
                            ]}
                          />
                        ),
                      }}
                      columns={[
                        {
                          title: "Date",
                          dataIndex: "date",
                          render: (d) => (
                            <Text strong>{dayjs(d).format("DD MMM YYYY (ddd)")}</Text>
                          ),
                        },
                        { title: "Payments", dataIndex: "count", align: "right", width: 90 },
                        {
                          title: "Cash",
                          dataIndex: "cash",
                          align: "right",
                          render: (v) => `₹${Number(v || 0).toLocaleString("en-IN")}`,
                        },
                        {
                          title: "Bank",
                          dataIndex: "bank",
                          align: "right",
                          render: (v) => `₹${Number(v || 0).toLocaleString("en-IN")}`,
                        },
                        {
                          title: "CC / Loan",
                          dataIndex: "cc",
                          align: "right",
                          render: (v) => `₹${Number(v || 0).toLocaleString("en-IN")}`,
                        },
                        {
                          title: "Daily Total",
                          dataIndex: "total",
                          align: "right",
                          render: (v) => (
                            <Text strong style={{ color: "#10b981", fontSize: 14 }}>
                              ₹{Number(v || 0).toLocaleString("en-IN")}
                            </Text>
                          ),
                        },
                      ]}
                    />
                  </div>
                </>
              ),
            },
            {
              key: "history",
              label: <Space><DollarOutlined />All Salary & Wage Entries ({filteredPayments.length})</Space>,
              children: (
                <>
                  {paymentFilterBar}
                  <div className="responsive-table-container">
                    <Table
                      dataSource={filteredPayments}
                      rowKey="_id"
                      size="small"
                      scroll={{ x: 700 }}
                      pagination={{ pageSize: 10 }}
                      locale={{ emptyText: <Empty description="No salary payments recorded yet" /> }}
                      columns={[
                        { title: "Date", dataIndex: "date", width: 120, render: (d) => dayjs(d).format("DD MMM YYYY") },
                        {
                          title: "Description",
                          dataIndex: "description",
                          render: (t, rec) => (
                            <Space size={6} wrap>
                              <Text strong>{t}</Text>
                              {rec.sourceTag === "daily_ledger" && <Tag color="cyan" style={{ fontSize: 10 }}>Daily Ledger</Tag>}
                            </Space>
                          ),
                        },
                        {
                          title: "Source",
                          dataIndex: "paymentSource",
                          width: 150,
                          render: (s) => {
                            const cfg = SOURCE_LABELS[s] || SOURCE_LABELS.home_cash;
                            return <Tag color={cfg.color}>{cfg.label}</Tag>;
                          },
                        },
                        { title: "Amount", dataIndex: "amount", align: "right", width: 120, render: (a) => <Text strong style={{ color: "#10b981" }}>₹{Number(a || 0).toLocaleString("en-IN")}</Text> },
                        { title: "Notes", dataIndex: "notes", ellipsis: true },
                        {
                          title: "",
                          width: 55,
                          render: (_, rec) => (
                            <Popconfirm title="Delete this payment entry?" onConfirm={() => handleDeletePayment(rec._id)} okButtonProps={{ danger: true }}>
                              <Button type="text" danger size="small" icon={<DeleteOutlined />} />
                            </Popconfirm>
                          ),
                        },
                      ]}
                    />
                  </div>
                </>
              ),
            },
          ]}
        />
      </Card>

      {/* Add/Edit Staff Modal */}
      <Modal
        title={editingStaff ? "Edit Staff Member" : "Add Staff Member"}
        open={staffModalOpen}
        onCancel={() => { setStaffModalOpen(false); setEditingStaff(null); }}
        onOk={handleSaveStaff}
        confirmLoading={submitting}
        okText={editingStaff ? "Update" : "Add"}
        destroyOnClose
      >
        <Form form={staffForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="name" label="Full Name" rules={[{ required: true, message: "Enter staff name" }]}>
            <Input placeholder="e.g., Ramesh Das" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="position" label="Role / Position" rules={[{ required: true, message: "Enter role" }]}>
                <Input placeholder="e.g., Karigar, Counter Staff" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="contact" label="Phone Number" rules={[{ required: true, message: "Enter phone number" }]}>
                <Input placeholder="e.g., 9876543210" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="payType" label="Pay Type" initialValue="monthly" rules={[{ required: true }]}>
                <Select onChange={(val) => setStaffPayType(val)}>
                  <Option value="monthly">Monthly Salary</Option>
                  <Option value="daily">Daily Wager</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="salary"
                label={staffPayType === "daily" ? "Daily Wage Rate (₹/day)" : "Monthly Salary (₹)"}
                rules={[{ required: true, message: "Enter amount" }]}
              >
                <InputNumber style={{ width: "100%" }} min={0} prefix="₹" placeholder={staffPayType === "daily" ? "600" : "12000"} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      {/* Pay Salary / Daily Wage Modal */}
      <Modal
        title={
          payingStaff
            ? `${payingStaff.payType === "daily" ? "Pay Daily Wage" : "Pay Salary"} — ${payingStaff.name}`
            : "Pay Staff"
        }
        open={payModalOpen}
        onCancel={() => { setPayModalOpen(false); setPayingStaff(null); }}
        onOk={handlePaySalary}
        confirmLoading={submitting}
        okText={payingStaff?.payType === "daily" ? "Record Wage" : "Record Salary"}
        okButtonProps={{ style: { background: "#10b981", borderColor: "#10b981" } }}
        destroyOnClose
      >
        <Form form={payForm} layout="vertical" style={{ marginTop: 12 }}>
          {payingStaff?.payType === "daily" && (
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name="daysWorked" label="Days Worked" initialValue={1} rules={[{ required: true }]}>
                  <InputNumber
                    style={{ width: "100%" }}
                    min={0.5}
                    step={0.5}
                    onChange={(days) => {
                      const d = Number(days) || 0;
                      const rate = Number(payingStaff?.salary) || 0;
                      payForm.setFieldsValue({
                        amount: Math.round(d * rate),
                        notes: `${d} day(s) @ ₹${rate.toLocaleString("en-IN")}/day`,
                      });
                    }}
                  />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item label="Daily Rate">
                  <Input value={`₹${Number(payingStaff?.salary || 0).toLocaleString("en-IN")} / day`} disabled />
                </Form.Item>
              </Col>
            </Row>
          )}
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="date" label="Payment Date" rules={[{ required: true }]}>
                <DatePicker style={{ width: "100%" }} format="DD MMM YYYY" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="amount" label="Amount (₹)" rules={[{ required: true, message: "Enter amount" }]}>
                <InputNumber style={{ width: "100%" }} min={1} prefix="₹" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="paymentSource" label="Debit From" rules={[{ required: true }]}>
            <Select onChange={(val) => setPaySource(val)}>
              <Option value="home_cash">💵 Home Cash</Option>
              <Option value="bank_account">🏦 Bank Account</Option>
              <Option value="credit_card">💳 Credit Card</Option>
              <Option value="cc_loan">🏦 CC Loan</Option>
            </Select>
          </Form.Item>
          {paySource === "credit_card" && (
            <Form.Item name="creditCardId" label="Select Credit Card" rules={[{ required: true, message: "Select a Credit Card" }]}>
              <Select placeholder="Choose Credit Card">
                {creditCards.map((c) => (
                  <Option key={c._id} value={c._id}>{c.cardName} •••• {c.last4Digits}</Option>
                ))}
              </Select>
            </Form.Item>
          )}
          {paySource === "cc_loan" && (
            <Form.Item name="ccLoanId" label="Select CC Loan Account" rules={[{ required: true, message: "Select a CC Loan account" }]}>
              <Select placeholder="Choose CC Loan account">
                {ccLoanAccounts.map((a) => (
                  <Option key={a._id} value={a._id}>{a.accountName} — {a.bankName}</Option>
                ))}
              </Select>
            </Form.Item>
          )}
          <Form.Item name="notes" label="Notes (Optional)">
            <Input.TextArea rows={2} placeholder="e.g., Monthly salary / daily wage / advance" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default StaffPage;
