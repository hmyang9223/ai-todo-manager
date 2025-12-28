"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { CheckSquare2, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";

/**
 * 로그인 폼 검증 스키마입니다.
 */
const loginFormSchema = z.object({
  email: z
    .string()
    .min(1, "이메일을 입력해주세요.")
    .email("올바른 이메일 형식이 아닙니다."),
  password: z
    .string()
    .min(1, "비밀번호를 입력해주세요.")
    .min(6, "비밀번호는 최소 6자 이상이어야 합니다."),
});


/**
 * 로그인 폼 데이터 타입입니다.
 */
type LoginFormData = z.infer<typeof loginFormSchema>;

/**
 * 로그인 페이지 컴포넌트입니다.
 */
const LoginPage = () => {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [checkingAuth, setCheckingAuth] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  /**
   * 이미 로그인된 사용자인지 확인합니다.
   */
  React.useEffect(() => {
    let mounted = true;

    const checkAuth = async () => {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (mounted && user) {
          // 이미 로그인된 경우 메인 페이지로 리다이렉트
          router.push("/");
        }
      } catch (error) {
        if (process.env.NODE_ENV === "development") {
          console.error("인증 상태 확인 실패:", error);
        }
      } finally {
        if (mounted) {
          setCheckingAuth(false);
        }
      }
    };

    checkAuth();

    return () => {
      mounted = false;
    };
  }, [router]);

  /**
   * React Hook Form 인스턴스를 생성합니다.
   */
  const form = useForm<LoginFormData>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  /**
   * 폼 제출 핸들러입니다.
   */
  const onSubmit = async (data: LoginFormData) => {
    try {
      setLoading(true);
      setError(null);

      const supabase = createClient();

      // Supabase Auth 로그인
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: data.email,
        password: data.password,
      });

      if (authError) {
        throw authError;
      }

      // 로그인 성공 시 메인 페이지로 이동
      router.push("/");
      router.refresh(); // 세션 상태 갱신
    } catch (err) {
      if (process.env.NODE_ENV === "development") {
        console.error("로그인 실패:", err);
      }

      // 사용자 친화적인 에러 메시지 표시
      let errorMessage = "로그인 중 오류가 발생했습니다. 다시 시도해주세요.";

      if (err instanceof Error) {
        const errorMsg = err.message.toLowerCase();

        if (
          errorMsg.includes("invalid login credentials") ||
          errorMsg.includes("invalid_credentials")
        ) {
          errorMessage = "이메일 또는 비밀번호가 올바르지 않습니다.";
        } else if (
          errorMsg.includes("email not confirmed") ||
          errorMsg.includes("email_not_confirmed")
        ) {
          errorMessage = "이메일 인증이 완료되지 않았습니다. 이메일을 확인해주세요.";
        } else if (errorMsg.includes("too many requests")) {
          errorMessage = "너무 많은 로그인 시도가 있었습니다. 잠시 후 다시 시도해주세요.";
        }
      }

      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  // 인증 상태 확인 중일 때 로딩 표시
  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <Loader2 className="mx-auto size-8 animate-spin text-muted-foreground" />
          <p className="mt-4 text-sm text-muted-foreground">로딩 중...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md space-y-8">
        {/* 로고 및 서비스 소개 */}
        <div className="text-center space-y-4">
          <div className="flex justify-center">
            <div className="flex items-center justify-center size-16 rounded-xl bg-primary text-primary-foreground">
              <CheckSquare2 className="size-8" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-3xl font-bold tracking-tight">AI Todo Manager</h1>
            <p className="text-muted-foreground">
              AI가 도와주는 스마트한 할 일 관리
            </p>
            <p className="text-sm text-muted-foreground">
              자연어로 할 일을 추가하고, AI가 분석해드립니다
            </p>
          </div>
        </div>

        {/* 로그인 폼 */}
        <Card>
          <CardHeader>
            <CardTitle>로그인</CardTitle>
            <CardDescription>
              이메일과 비밀번호를 입력하여 로그인하세요
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                {/* 에러 메시지 표시 */}
                {error && (
                  <div
                    className="rounded-md bg-destructive/15 border border-destructive/50 p-3 text-sm text-destructive"
                    role="alert"
                  >
                    {error}
                  </div>
                )}

                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>이메일</FormLabel>
                      <FormControl>
                        <Input
                          type="email"
                          placeholder="example@email.com"
                          disabled={loading}
                          autoComplete="email"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>비밀번호</FormLabel>
                      <FormControl>
                        <Input
                          type="password"
                          placeholder="비밀번호를 입력하세요"
                          disabled={loading}
                          autoComplete="current-password"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Button
                  type="submit"
                  className="w-full"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 size-4 animate-spin" />
                      로그인 중...
                    </>
                  ) : (
                    "로그인"
                  )}
                </Button>
              </form>
            </Form>

            {/* 회원가입 링크 */}
            <div className="mt-6 text-center text-sm">
              <span className="text-muted-foreground">계정이 없으신가요? </span>
              <Link
                href="/signup"
                className="font-medium text-primary hover:underline"
              >
                회원가입
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default LoginPage;

