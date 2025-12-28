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
  FormDescription,
} from "@/components/ui/form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";

/**
 * 회원가입 폼 검증 스키마입니다.
 */
const signupFormSchema = z
  .object({
    email: z
      .string()
      .min(1, "이메일을 입력해주세요.")
      .email("올바른 이메일 형식이 아닙니다."),
    password: z
      .string()
      .min(1, "비밀번호를 입력해주세요.")
      .min(6, "비밀번호는 최소 6자 이상이어야 합니다."),
    confirmPassword: z
      .string()
      .min(1, "비밀번호 확인을 입력해주세요."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "비밀번호가 일치하지 않습니다.",
    path: ["confirmPassword"],
  });

/**
 * 회원가입 폼 데이터 타입입니다.
 */
type SignupFormData = z.infer<typeof signupFormSchema>;

/**
 * 회원가입 페이지 컴포넌트입니다.
 */
const SignupPage = () => {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [checkingAuth, setCheckingAuth] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);

  /**
   * 이미 로그인된 사용자인지 확인합니다.
   */
  React.useEffect(() => {
    const checkAuth = async () => {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          // 이미 로그인된 경우 메인 페이지로 리다이렉트
          router.push("/");
          router.refresh();
        }
      } catch (error) {
        if (process.env.NODE_ENV === "development") {
          console.error("인증 상태 확인 실패:", error);
        }
      } finally {
        setCheckingAuth(false);
      }
    };

    checkAuth();
  }, [router]);

  /**
   * React Hook Form 인스턴스를 생성합니다.
   */
  const form = useForm<SignupFormData>({
    resolver: zodResolver(signupFormSchema),
    defaultValues: {
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  /**
   * 폼 제출 핸들러입니다.
   */
  const onSubmit = async (data: SignupFormData) => {
    try {
      setLoading(true);
      setError(null);
      setSuccessMessage(null);

      const supabase = createClient();

      // Supabase Auth 회원가입
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: data.email,
        password: data.password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: {
            name: data.email.split("@")[0], // 기본 이름으로 이메일 앞부분 사용
          },
        },
      });

      if (authError) {
        throw authError;
      }

      // 이메일 확인이 필요한 경우 (session이 null)
      if (!authData.session) {
        // 이메일 확인 안내 메시지 표시
        setSuccessMessage(
          "회원가입이 완료되었습니다. 이메일을 확인하여 계정을 활성화해주세요."
        );
        setError(null);
        
        // 3초 후 로그인 페이지로 이동
        setTimeout(() => {
          router.push("/login");
        }, 3000);
        return;
      }

      // 이메일 확인이 필요 없는 경우 (즉시 세션 생성) 메인 페이지로 이동
      router.push("/");
    } catch (err) {
      if (process.env.NODE_ENV === "development") {
        console.error("회원가입 실패:", err);
      }

      // 사용자 친화적인 에러 메시지 표시
      let errorMessage = "회원가입 중 오류가 발생했습니다. 다시 시도해주세요.";

      if (err instanceof Error) {
        const errorMsg = err.message.toLowerCase();

        if (errorMsg.includes("user already registered") || errorMsg.includes("already registered")) {
          errorMessage = "이미 등록된 이메일입니다.";
        } else if (errorMsg.includes("password") && errorMsg.includes("at least")) {
          errorMessage = "비밀번호는 최소 6자 이상이어야 합니다.";
        } else if (errorMsg.includes("invalid email")) {
          errorMessage = "올바른 이메일 형식이 아닙니다.";
        } else if (errorMsg.includes("email rate limit")) {
          errorMessage = "이메일 전송 한도를 초과했습니다. 잠시 후 다시 시도해주세요.";
        } else if (errorMsg.includes("email")) {
          errorMessage = "이메일 관련 오류가 발생했습니다. 다시 시도해주세요.";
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
            <h1 className="text-3xl font-bold tracking-tight">AI 할 일 관리</h1>
            <p className="text-muted-foreground">
              AI와 함께하는 스마트한 할 일 관리 서비스
            </p>
            <p className="text-sm text-muted-foreground">
              자연어로 할 일을 추가하고, AI가 분석해드립니다
            </p>
          </div>
        </div>

        {/* 회원가입 폼 */}
        <Card>
          <CardHeader>
            <CardTitle>회원가입</CardTitle>
            <CardDescription>
              이메일과 비밀번호를 입력하여 계정을 만드세요
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                {/* 성공 메시지 표시 */}
                {successMessage && (
                  <div
                    className="rounded-md bg-green-50 dark:bg-green-950/50 border border-green-200 dark:border-green-900/50 p-3 text-sm text-green-800 dark:text-green-200"
                    role="alert"
                  >
                    {successMessage}
                  </div>
                )}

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
                      <FormDescription>
                        로그인에 사용할 이메일 주소를 입력하세요
                      </FormDescription>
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
                          autoComplete="new-password"
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        최소 6자 이상의 비밀번호를 입력하세요
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="confirmPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>비밀번호 확인</FormLabel>
                      <FormControl>
                        <Input
                          type="password"
                          placeholder="비밀번호를 다시 입력하세요"
                          disabled={loading}
                          autoComplete="new-password"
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
                      회원가입 중...
                    </>
                  ) : (
                    "회원가입"
                  )}
                </Button>
              </form>
            </Form>

            {/* 로그인 링크 */}
            <div className="mt-6 text-center text-sm">
              <span className="text-muted-foreground">이미 계정이 있으신가요? </span>
              <Link
                href="/login"
                className="font-medium text-primary hover:underline"
              >
                로그인
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default SignupPage;

