"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useUpdateSunatProfileSol } from "@/features/sunat/sunat-profile/hooks/use-update-sunat-profile-sol";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";
import {
  type UpdateSunatProfileSolFormValues,
  updateSunatProfileSolSchema,
} from "@/features/sunat/sunat-profile/schemas/create-sunat-profile.schema";
import {
  getSunatProfileErrorMessage,
  getSunatProfileFieldErrors,
} from "@/features/sunat/sunat-profile/utils/sunat-profile-error.util";
import { notifySunatProfileSaved } from "@/features/sunat/sunat-profile/utils/sunat-profile-save-feedback";

interface EditSolModalProps {
  /** RUC whose SOL user/password change. `null` closes the modal. */
  profile: SunatProfile | null;
  onClose: () => void;
}

const EMPTY: UpdateSunatProfileSolFormValues = { solUser: "", solPassword: "" };

/** Changes SOL user and password of a RUC already configured, with the same SUNAT check as the creation. */
export default function EditSolModal({ profile, onClose }: EditSolModalProps) {
  const updateSol = useUpdateSunatProfileSol();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<UpdateSunatProfileSolFormValues>({
    resolver: zodResolver(updateSunatProfileSolSchema),
    defaultValues: EMPTY,
    mode: "onBlur",
  });

  useEffect(() => {
    if (profile) {
      form.reset(EMPTY);
      setSubmitError(null);
    }
  }, [profile, form]);

  function handleSubmit(values: UpdateSunatProfileSolFormValues) {
    if (!profile) {
      return;
    }

    setSubmitError(null);

    updateSol.mutate(
      { id: profile.id, ...values },
      {
        onSuccess: (result) => {
          notifySunatProfileSaved(result, "Usuario y clave SOL actualizados.");
          onClose();
        },
        onError: (error) => {
          const message = getSunatProfileErrorMessage(error);

          for (const { field, message: fieldMessage } of getSunatProfileFieldErrors(error)) {
            if (field === "solUser" || field === "solPassword") {
              form.setError(field, { message: fieldMessage });
            }
          }

          setSubmitError(message);
          toast.error(message);
        },
      },
    );
  }

  return (
    <Dialog
      open={profile !== null}
      onOpenChange={(open) => {
        if (!open && !updateSol.isPending) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" />
            Editar usuario y clave SOL
          </DialogTitle>
          <DialogDescription>
            RUC {profile?.ruc}. Comprobamos el usuario y la clave con SUNAT antes de guardar. Si
            SUNAT no responde, se guardan igual y quedan como no verificados.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="grid gap-4">
            {submitError ? (
              <Alert variant="destructive" data-testid="edit-sol-error">
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            ) : null}

            <FormField
              control={form.control}
              name="solUser"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Usuario SOL</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="Usuario SOL" autoComplete="off" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="solPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Clave SOL</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="password"
                      placeholder="Clave SOL"
                      autoComplete="new-password"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={onClose}
                disabled={updateSol.isPending}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={updateSol.isPending}>
                {updateSol.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Verificando...
                  </>
                ) : (
                  "Verificar y guardar"
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
