import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import { TransferForm } from "@/components/inventory/transfer-form";
import { toast } from "sonner";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../services/AuthProvider";
import { createStockTransfer } from "../../services/api";

const CreateTransfer = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const { token } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // A stock row can open this with itself on the first line.
  const startItem = location.state?.inventory_item_id ? String(location.state.inventory_item_id) : null;

  const onSubmit = async (values) => {
    try {
      const result = await createStockTransfer(token, values);
      if (result.ok) {
        toast.success(`Transfer ${result.data.number} saved.`);
        navigate("/inventory/transfers");
      } else if (result.error) {
        toast.error(result.error);
      }
    } catch (error) {
      console.log("Error creating transfer:", error);
      toast.error("Failed to save the transfer.");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Sidebar onCollapseChange={setSidebarCollapsed} />
      <div className={`${sidebarCollapsed ? "ml-16" : "ml-64"} transition-all duration-300 flex h-screen flex-col`}>
        <Header />
        <main className="flex min-h-0 flex-1 flex-col space-y-6 p-6">
          <DynamicBreadCrumb />
          <TransferForm
            token={token}
            title="Create Transfer"
            submitLabel="Create Transfer"
            startItem={startItem}
            onSubmit={onSubmit}
          />
        </main>
      </div>
    </div>
  );
};

export default CreateTransfer;
