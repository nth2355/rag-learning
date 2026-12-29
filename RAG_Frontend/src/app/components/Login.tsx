import { Link, useNavigate } from "react-router";
import { LockKeyhole, Mail } from "lucide-react";
import { notify } from "../services/notifications";
import { useNotificationState } from "../hooks/useNotificationState";
import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import { loginUser } from "../services/api";
import { AuthLayout } from "./AuthLayout";
import logo from "../../../assets/memora_logo.png";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

export function Login() {
  const navigate = useNavigate();
  const { login } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useNotificationState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      // 1. Gọi API login xuống FastAPI Backend thông qua api.ts
      const data = await loginUser({ email, password });

      // 2. Kích hoạt lưu trạng thái đăng nhập toàn cục vào AppContext & localStorage
      login(data.access_token, data.role, data.full_name);
      notify.success("Đăng nhập thành công.");

      // 3. Phân quyền điều hướng trang dựa theo vai trò (Role) từ Backend trả về
      if (data.role === "teacher") {
        navigate("/dashboard", { replace: true }); // Trang quản trị tài liệu/đề thi của giáo viên
      } else {
        navigate("/quiz", { replace: true });      // Trang làm bài thi/chat trợ lý của học sinh
      }
    } catch (err: any) {
      // Bắt lỗi chi tiết từ Backend (ví dụ: "Email hoặc mật khẩu không chính xác")
      setError(err.message || "Đăng nhập thất bại. Vui lòng kiểm tra lại.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Đăng Nhập"
      description="Chào mừng bạn quay trở lại Mnemora."
      brand={
        <>
          <div className="w-full max-w-lg rounded-xl bg-logo-surface p-4 sm:p-6">
            <img src={logo} alt="Biểu tượng Mnemora" className="h-auto w-full object-contain" />
          </div>
          <div className="space-y-2">
            <p className="text-2xl font-bold tracking-tight">Mnemora</p>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              Học tập thông minh hơn cùng kho tri thức của bạn.
            </p>
          </div>
        </>
      }
      footer={<p className="text-sm text-muted-foreground">Chưa có tài khoản?{" "}<Link to="/register" className="font-medium text-primary-text hover:underline">Đăng ký ngay</Link></p>}
    >
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="login-email">Email trường học</Label>
            <div className="relative">
              <Mail aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                className="h-11 pl-10"
                placeholder="name@university.edu.vn"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="login-password">Mật khẩu</Label>
            <div className="relative">
              <LockKeyhole aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                className="h-11 pl-10"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={isSubmitting}
            size="lg"
            className="h-11 w-full"
          >
            {isSubmitting ? "Đang xác thực..." : "Đăng Nhập"}
          </Button>
        </form>

    </AuthLayout>
  );
}
