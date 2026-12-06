import React from "react";
import FeatureCard from "./FeatureCard";
import { Lock, Zap, HardDrive } from "lucide-react";

const features = [
  {
    icon: <Lock className="w-7 h-7 text-blue-600" />,
    title: "Browser-Based Processing",
    description:
      "Every tool processes files locally in your browser—no server uploads are needed.",
    gradient: "from-cyan-500 to-blue-500",
  },
  {
    icon: <Zap className="w-7 h-7 text-orange-500" />,
    title: "Private by Design",
    description:
      "Your files stay on your device and are not sent to a server or stored online.",
    gradient: "from-amber-500 to-orange-500",
  },
  {
    icon: <HardDrive className="w-7 h-7 text-teal-500" />,
    title: "Free & No Sign-Up",
    description:
      "Choose a tool, process your file, and download the result without creating an account.",
    gradient: "from-emerald-500 to-teal-500",
  },
];

const FeatureSection = () => {
  return (
    <section id="feature" className="max-w-6xl mx-auto px-6 py-16">
      <div className="grid mt-10 grid-cols-1 md:grid-cols-3 gap-6">
        {features.map((feature, idx) => (
          <FeatureCard key={idx} {...feature} index={idx} />
        ))}
      </div>
    </section>
  );
};

export default FeatureSection;
