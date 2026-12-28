import { useNavigate } from "react-router";
import { useNotificationState } from "../hooks/useNotificationState";
import React, { useState } from "react";
import { registerUser } from "../services/api";
import { AuthLayout } from "./AuthLayout";

export function Register() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"student" | "teacher">("student");
  const [error, setError] = useNotificationState<string>("");
  const [success, setSuccess] = useNotificationState<string>("", "success");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setIsSubmitting(true);

    try {
      // 1. Gọi API đăng ký xuống FastAPI Backend
      await registerUser({
        email,
        password,
        full_name: fullName,
        role: role,
      });

      setSuccess("Đăng ký tài khoản thành công! Bạn có thể đăng nhập.");

      navigate("/login", { replace: true });
    } catch (err: any) {
      setError(err.message || "Đăng ký thất bại. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Tạo Tài Khoản"
      description="Đăng ký tham gia hệ thống quản lý đề thi & RAG"
      footer={<p className="text-xs text-muted-foreground">Đã có tài khoản? <a href="/login" className="font-medium text-foreground hover:underline">Đăng nhập ngay</a></p>}
    >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="text-sm font-weight-medium">Họ và tên</label>
            <input
              type="text"
              required
              className="w-full rounded-md border border-[var(--border)] bg-[var(--input-background)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
              placeholder="Nguyễn Văn A"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-weight-medium">Email trường học</label>
            <input
              type="email"
              required
              className="w-full rounded-md border border-[var(--border)] bg-[var(--input-background)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
              placeholder="name@university.edu.vn"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-weight-medium">Mật khẩu (Tối thiểu 6 ký tự)</label>
            <input
              type="password"
              required
              minLength={6}
              className="w-full rounded-md border border-[var(--border)] bg-[var(--input-background)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-weight-medium">Vai trò của bạn</label>
            <select
              className="w-full rounded-md border border-[var(--border)] bg-[var(--input-background)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
              value={role}
              onChange={(e) => setRole(e.target.value as "student" | "teacher")}
            >
              <option value="student">Học sinh / Sinh viên</option>
              <option value="teacher">Giáo viên / Giảng viên</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-md bg-[var(--primary)] py-2.5 text-sm font-weight-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            {isSubmitting ? "Đang xử lý..." : "Đăng Ký"}
          </button>
        </form>

    </AuthLayout>
  );
}
