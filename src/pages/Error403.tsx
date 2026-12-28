import { Button } from "@/components/ui/button";
import { ShieldAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";

export default function Error403Page() {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-background text-foreground p-6">
      <div className="w-24 h-24 bg-red-500/10 rounded-full flex items-center justify-center mb-6">
        <ShieldAlert className="w-12 h-12 text-red-500" />
      </div>
      <h1 className="text-4xl font-bold mb-2">403 - Access Denied</h1>
      <p className="text-muted-foreground text-center max-w-md mb-8">
        You do not have permission to perform this action. If you believe this is an error, please contact your administrator.
      </p>
      <div className="flex gap-4">
        <Button onClick={() => navigate(-1)} variant="outline">
          Go Back
        </Button>
        <Button onClick={() => navigate("/dashboard")}>
          Return to Dashboard
        </Button>
      </div>
    </div>
  );
}
