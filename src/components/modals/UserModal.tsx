"use client";

import { User } from "@/interfaces/IUser";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import UserForm from "../forms/UserForm";

interface UserModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  onUserSaved: () => void;
  mockup?: boolean;
}

export default function UserModal({
  open,
  onClose,
  user,
  onUserSaved,
  mockup = false,
}: UserModalProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(open) => (!open ? onClose() : undefined)}
    >
      <DialogContent
        className={`!max-w-[90vw] !w-full ${mockup ? "sm:!max-w-[760px] max-h-[90vh] overflow-y-auto" : "sm:!max-w-[600px]"}`}
      >
        <DialogHeader>
          <DialogTitle>
            {user ? "Editar Usuario" : "Nuevo Usuario"}
          </DialogTitle>
        </DialogHeader>
        <UserForm user={user} onUserSaved={onUserSaved} mockup={mockup} />
      </DialogContent>
    </Dialog>
  );
}
