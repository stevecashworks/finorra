
"use client"
import {BallTriangle} from "react-loader-spinner"
import {redirect} from "next/navigation"
import {useEffect} from "react"


export default function Home() {
  useEffect(()=>{
    setTimeout( ()=>{redirect("/home")},3000)
  },[])
  return (
    <div className="flex w-screen h-screen items-center justify-center">

    <BallTriangle
height={100}
width={100}
radius={5}
color="#4fa94d"
ariaLabel="ball-triangle-loading"
wrapperStyle={{}}
wrapperClass=""
visible={true}
/>
    </div>
     );
}
