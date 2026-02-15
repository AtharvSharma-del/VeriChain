import React, { useState } from "react";

function App() {

  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);

  const handleUpload = async () => {

    if (!file) {
      alert("Select file first");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    console.log("Sending request to backend...");

    const response = await fetch("http://localhost:5000/detect", {
      method: "POST",
      body: formData
    });

    const data = await response.json();

    console.log("BACKEND RESPONSE:", data);

    setResult(data);
  };

  return (
    <div style={{textAlign:"center",marginTop:"50px"}}>

      <h1>VeriChain</h1>

      <input
        type="file"
        onChange={(e)=>setFile(e.target.files[0])}
      />

      <br/><br/>

      <button onClick={handleUpload}>
        Verify Content
      </button>

      {result && (
        <div>
          <h2>Status: {result.status}</h2>
          <h3>Trust Score: {result.trustScore}%</h3>
        </div>
      )}

    </div>
  );
}

export default App;
