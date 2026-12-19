import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";

interface ReviewFooterProps {
  itemCount: number;
  supplierCount: number;
}

const ReviewFooter = ({ itemCount, supplierCount }: ReviewFooterProps) => {
  const navigate = useNavigate();

  return (
    <div className="shrink-0 border-t bg-card px-3 py-2 sm:px-4">
      <Button
        className="w-full h-11 text-sm font-semibold gap-2"
        onClick={() => navigate("/analise")}
      >
        Analisar cotação
        <ArrowRight className="h-5 w-5" />
      </Button>

    </div>
  );
};

export default ReviewFooter;
