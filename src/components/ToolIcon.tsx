import { FileStack, Scissors, Minimize2, ImagePlus, FileImage, FileText } from 'lucide-react';
import type { ToolSummary } from '../config/site';

export function ToolIcon({
  id,
  className = 'w-6 h-6',
}: {
  id: ToolSummary['id'];
  className?: string;
}) {
  switch (id) {
    case 'merge':
      return <FileStack className={className} aria-hidden="true" />;
    case 'split':
      return <Scissors className={className} aria-hidden="true" />;
    case 'compress':
      return <Minimize2 className={className} aria-hidden="true" />;
    case 'jpg-to-pdf':
      return <ImagePlus className={className} aria-hidden="true" />;
    case 'pdf-to-jpg':
      return <FileImage className={className} aria-hidden="true" />;
    case 'text-to-pdf':
      return <FileText className={className} aria-hidden="true" />;
  }
}
