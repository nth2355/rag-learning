import { Link, useNavigate } from "react-router";
import { useNotificationState } from "../hooks/useNotificationState";
import React, { useState } from "react";
import { registerUser } from "../services/api";
import { AuthLayout } from "./AuthLayout";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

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
      footer={<p className="text-sm text-muted-foreground">Đã có tài khoản?{" "}<Link to="/login" className="font-medium text-primary-text hover:underline">Đăng nhập ngay</Link></p>}
    >
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="register-name">Họ và tên</Label>
            <Input
              id="register-name"
              type="text"
              required
              autoComplete="name"
              className="h-11"
              placeholder="Nguyễn Văn A"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="register-email">Email trường học</Label>
            <Input
              id="register-email"
              type="email"
              required
              autoComplete="email"
              className="h-11"
              placeholder="name@university.edu.vn"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="register-password">Mật khẩu (Tối thiểu 6 ký tự)</Label>
            <Input
              id="register-password"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              className="h-11"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="register-role">Vai trò của bạn</Label>
            <select
              id="register-role"
              className="h-11 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
              value={role}
              onChange={(e) => setRole(e.target.value as "student" | "teacher")}
            >
              <option value="student">Học sinh / Sinh viên</option>
              <option value="teacher">Giáo viên / Giảng viên</option>
            </select>
          </div>

          <Button
            type="submit"
            disabled={isSubmitting}
            size="lg"
            className="h-11 w-full"
          >
            {isSubmitting ? "Đang xử lý..." : "Đăng Ký"}
          </Button>
        </form>

    </AuthLayout>
  );
}
